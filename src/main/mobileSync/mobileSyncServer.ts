/**
 * Zero-Server Local / Tailscale Companion Sync Bridge for BotArk iOS.
 *
 * Runs strictly inside BotArk Desktop (opt-in, no cloud relay server):
 * - Discovers LAN Wi-Fi & Tailscale IPv4 addresses automatically
 * - Issues short-lived 256-bit QR pairing tokens (`botark://pair?...`)
 * - Authenticates paired iOS devices with SHA-256 hashed Bearer tokens stored in `mobile-sync-devices.json` (`0600`)
 * - Streams live workspace snapshots, message deltas, tool calls, typing, status & approvals over WebSocket
 * - Relays iOS user sends / stop / new-session / approval decisions into BotArk Desktop's native adapters
 * - Optionally exports AES-256-GCM encrypted Hermes direct-connect credentials (or standalone `.botark-sync` AirDrop bundle)
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import {
  applyMobileSnapshotPatch,
  buildPairingUri,
  MOBILE_SYNC_DECISIONS_CAPABILITY,
  MOBILE_SYNC_ORCA_PLATFORM_CAPABILITY,
  MOBILE_SYNC_ROOM_CREATE_CAPABILITY,
  MOBILE_SYNC_SECRET_INPUT_CAPABILITY,
  MOBILE_SYNC_SNAPSHOT_PATCH_CAPABILITY,
  sanitizeMobileSyncJson,
  serverCapabilitiesForMobileClient,
  stripDecisionsFromApprovalList,
  stripDecisionsFromMobileSnapshot,
  stripDecisionsFromMobileSnapshotPatch,
  stripOrcaFromMobileSnapshot,
  stripSecretInputFromDecisionList,
  stripSecretInputFromMobileSnapshot,
  stripSecretInputFromMobileSnapshotPatch,
  validateMobileDecisionDecideInput,
  validateMobileRoomCreateInput,
  type DirectHermesCredential,
  type MobileBridgeLiveEvent,
  type MobileDecisionDecideCommand,
  type MobileDecisionDecideResult,
  type MobilePlatformId,
  type MobileRelayCommand,
  type MobileRoomCreateCommand,
  type MobileRoomCreateResult,
  type MobileRoomSendCommand,
  type MobileSendCommand,
  type MobileSendResult,
  type MobileHostEntry,
  type MobileRelayStatusView,
  type MobileSyncedDecision,
  type MobileSyncStateView,
  type MobileWorkspaceSnapshot,
  type MobileWorkspaceSnapshotPatch,
  type PairedMobileDeviceView,
  MOBILE_CAPS_HEADER,
  MOBILE_CAP_OPEN_PLATFORMS,
  legacyMobileSnapshot,
} from '@shared/mobileSync'
import { readJsonFile, writeJsonAtomic } from '../jsonFile'
import {
  encryptAesGcmCombined,
  fingerprintFromKey,
  generateAes256KeyBase64Url,
  generateRandomToken,
  safeEqualText,
  sha256Hex
} from './mobileSyncCrypto'
import { AUTH_LOCKED_MESSAGE, AuthFailureLimiter, type AuthLimiterOptions } from './mobileSyncAuthLimiter'
import { HOST_RESCAN_INTERVAL_MS, discoverReachableHostEntries, sameHostSet } from './mobileSyncHosts'
import { MobileSessionsHub } from './mobileSyncSessionsHub'
import { MOBILE_CAP_MCP } from '@shared/mobileSyncMcp'
import { McpHub, type McpHubDeps } from './mcp/mcpHub'
import { MOBILE_CAP_SESSIONS, approvalKey, withoutSessionsWidgets, type InteractionRecord, type MobileQuery, type MobileQueryResult } from '@shared/mobileSyncSessions'

export { discoverReachableLanHosts, discoverReachableHostEntries } from './mobileSyncHosts'
import { MobileSnapshotJsonEncoder } from './snapshotJson'

const DEFAULT_PORT = 19472
const PAIR_TTL_MS = 10 * 60 * 1000
const MAX_BODY_BYTES = 16 * 1024 * 1024
/** GOXF #92: /send carries files up to the desktop Composer's 50 MB cap, base64-encoded (4/3) plus JSON. */
const MAX_SEND_BODY_BYTES = 72 * 1024 * 1024
const MAX_REPLY_QUOTE_CHARS = 2000
const DEVICE_SEEN_UPDATE_MS = 60_000
export const SEND_RETRY_TTL_MS = 2 * 60 * 1000
const SEND_ACK_TIMEOUT_MS = 5_000
const MAX_SEND_RECORDS = 512
const MAX_ROOM_CREATE_RECORDS = 256
const MAX_DECISION_RECORDS = 256
const RESOLVED_DECISION_TTL_MS = 10 * 60 * 1000
const MAX_WS_BUFFERED_BYTES = 16 * 1024 * 1024
const HEARTBEAT_INTERVAL_MS = 15_000
const WS_HEARTBEAT_PAYLOAD = 'botark'

/** Lazily UTF-8 encoded once per distinct outbound frame and shared across fan-out sockets. */
interface OutboundFrame {
  text: string
  bytes?: Buffer
}

interface ClientSocket {
  deviceId: string
  openPlatforms: boolean
  /** #94: decodes sessions / options / cards / interactions. */
  sessions: boolean
  /** #96: gets `mcp` events (pending confirmations). */
  mcp: boolean
  awaitingPong: boolean
  /** Consecutive heartbeat intervals without a pong (mobile sleep/background tolerance). */
  missedPongs: number
  ready: boolean
  supportsSnapshotPatch: boolean
  /**
   * Advertised `orca-platform-v1`: this client's platform enum decodes
   * `'orca'`. Clients without it get Orca stripped from every snapshot,
   * never receive snapshot patches (a patch could reintroduce Orca
   * entries), and never receive live events for Orca bots/accounts.
   */
  supportsOrcaPlatform: boolean
  /** Advertised `room-create-v1`: receives desktop server capabilities in snapshots. */
  supportsRoomCreate: boolean
  /** Advertised `decisions-v1`: receives unified decisions and enriched approval option metadata. */
  supportsDecisions: boolean
  /** Advertised `secret-input-v1`: receives masked secret-input decision metadata. */
  supportsSecretInput: boolean
}

/** Parses a `caps=a,b` query value into a capability set. */
function parseCapabilities(raw: string | null | undefined): Set<string> {
  return new Set(
    (raw || '')
      .split(',')
      .map((cap) => cap.trim())
      .filter(Boolean)
  )
}

/** What a client can decode; decides which snapshot it gets. */
type ClientView = Pick<
  ClientSocket,
  'openPlatforms' | 'sessions' | 'supportsOrcaPlatform' | 'supportsRoomCreate' | 'supportsDecisions' | 'supportsSecretInput'
>

const LEGACY_CLIENT_VIEW: ClientView = {
  openPlatforms: false,
  sessions: false,
  supportsOrcaPlatform: false,
  supportsRoomCreate: false,
  supportsDecisions: false,
  supportsSecretInput: false
}

/**
 * Capabilities from the `caps` query and the X-BotArk-Capabilities header (upstream) plus the
 * X-BotArk-Caps header (GOXF).
 */
function requestCapabilities(req: IncomingMessage, query: string | null | undefined): Set<string> {
  const caps = parseCapabilities(query)
  for (const name of [MOBILE_CAPS_HEADER, 'x-botark-capabilities']) {
    const header = req.headers[name]
    for (const cap of parseCapabilities(Array.isArray(header) ? header.join(',') : header)) caps.add(cap)
  }
  return caps
}

function clientViewFromCaps(caps: Set<string>): ClientView & { supportsSnapshotPatch: boolean; mcp: boolean } {
  return {
    openPlatforms: caps.has(MOBILE_CAP_OPEN_PLATFORMS),
    sessions: caps.has(MOBILE_CAP_SESSIONS),
    mcp: caps.has(MOBILE_CAP_MCP),
    supportsSnapshotPatch: caps.has(MOBILE_SYNC_SNAPSHOT_PATCH_CAPABILITY),
    supportsOrcaPlatform: caps.has(MOBILE_SYNC_ORCA_PLATFORM_CAPABILITY),
    supportsRoomCreate: caps.has(MOBILE_SYNC_ROOM_CREATE_CAPABILITY),
    supportsDecisions: caps.has(MOBILE_SYNC_DECISIONS_CAPABILITY),
    supportsSecretInput: caps.has(MOBILE_SYNC_DECISIONS_CAPABILITY) && caps.has(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)
  }
}

function clientViewKey(view: ClientView): string {
  return `${view.supportsOrcaPlatform ? 'orca' : 'legacy'}:${view.openPlatforms ? 'open' : 'closed'}:${
    view.sessions ? 'sessions' : 'plain'
  }:${view.supportsRoomCreate ? 'room-create' : 'base'}:${
    view.supportsDecisions ? (view.supportsSecretInput ? 'secrets' : 'decisions') : 'no-decisions'
  }`
}

interface PendingSend {
  fingerprint: string
  result?: MobileSendResult
  waiters: Set<(result: MobileSendResult) => void>
  expiresAt: number
}

interface PendingRoomCreate {
  fingerprint: string
  result?: MobileRoomCreateResult
  waiters: Set<(result: MobileRoomCreateResult) => void>
  expiresAt: number
}

interface PendingDecision {
  fingerprint: string
  result?: MobileDecisionDecideResult
  waiters: Set<(result: MobileDecisionDecideResult) => void>
  expiresAt: number
}

interface StoredDeviceRecord {
  deviceId: string
  deviceName: string
  deviceModel?: string
  tokenHash: string
  pairedAtMs: number
  lastSeenAtMs: number
}

interface StoredDeviceFile {
  devices: StoredDeviceRecord[]
}

export interface MobileSyncServerOptions {
  storePath?: string
  defaultPort?: number
  hostName?: string
  appVersion?: string
  getDirectCredentials?: () => DirectHermesCredential[]
  onCommand?: (command: MobileRelayCommand) => void
  onSendMessage?: (command: MobileSendCommand) => Promise<MobileSendResult>
  /** #94: session list / history, answered by the renderer. */
  onQuery?: (query: MobileQuery) => Promise<MobileQueryResult>
  onSendRoomMessage?: (command: MobileRoomSendCommand) => Promise<MobileSendResult>
  onCreateRoom?: (command: MobileRoomCreateCommand) => Promise<MobileRoomCreateResult>
  onDecideDecision?: (command: MobileDecisionDecideCommand) => Promise<MobileDecisionDecideResult>
  sendAckTimeoutMs?: number
  heartbeatIntervalMs?: number
  refreshSnapshot?: () => Promise<void>
  onStateChange?: (state: MobileSyncStateView) => void
  /** Test hook: replaces network-interface discovery. */
  discoverHosts?: () => MobileHostEntry[]
  /** Interval for re-scanning addresses (default 30s). */
  hostRescanIntervalMs?: number
  /** #95 方案 B: relay tunnel status shown in settings. */
  getRelay?: () => MobileRelayStatusView
  /** Failed pairing/token checks → /pair 429 lockout (defaults in mobileSyncAuthLimiter.ts). */
  authLimit?: Partial<AuthLimiterOptions>
  /** #96 MCP 控制: where settings / the sealed token live (tests pass in-memory ones). */
  mcpStore?: McpHubDeps['store']
  mcpConfirmTtlMs?: number
}

export const MOBILE_SEND_UNCONFIRMED = {
  ok: false,
  status: 503,
  message: 'Desktop did not confirm that it queued the message'
} as const

export const MOBILE_ROOM_CREATE_UNCONFIRMED = {
  ok: false,
  status: 503,
  code: 'unavailable',
  message: 'Desktop did not confirm room creation'
} as const

export const MOBILE_DECISION_DECIDE_UNCONFIRMED = {
  ok: false,
  status: 503,
  code: 'unavailable',
  message: 'Desktop did not confirm the decision'
} as const

// discoverReachableLanHosts lives in ./mobileSyncHosts (GOXF #95) and is re-exported above;
// upstream's copy here was unchanged since v0.22.0.

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = sanitizeMobileSyncJson(JSON.stringify(payload))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  res.end(body)
}

async function readJsonBody(req: IncomingMessage, limit = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > limit) throw new Error('Payload too large')
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  const parsed = JSON.parse(text) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON object expected')
  }
  return parsed as Record<string, unknown>
}

/** GOXF #92: optional quote fields on /send; anything malformed is dropped, not rejected (old phones send none). */
export function readReply(body: Record<string, unknown>): Pick<MobileSendCommand, 'replyToId' | 'replyQuote'> {
  const id = typeof body['replyToId'] === 'string' ? body['replyToId'].trim() : ''
  const quote = typeof body['replyQuote'] === 'string' ? body['replyQuote'].trim().slice(0, MAX_REPLY_QUOTE_CHARS) : ''
  if (!quote || id.length > 256) return {}
  return { ...(id ? { replyToId: id } : {}), replyQuote: quote }
}

export class MobileSyncServer {
  private server: Server | null = null
  private wss: WebSocketServer | null = null
  private lifecycle = Promise.resolve<unknown>(undefined)
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private port: number | null = null
  private hostEntries: MobileHostEntry[] = []
  private hostRescan: ReturnType<typeof setInterval> | null = null
  private pairToken: string | null = null
  private pairKey: string | null = null
  private pairExpiresAtMs: number | null = null
  private includeDirectCredentials = true
  private latestSnapshot: MobileWorkspaceSnapshot
  private botPlatformsRef: MobileWorkspaceSnapshot['bots'] | undefined
  private readonly botPlatformById = new Map<string, MobilePlatformId>()
  /** Cached filtered views of `latestSnapshot`, keyed by its identity. */
  private readonly filteredSnapshotCache = new Map<
    string,
    { source: MobileWorkspaceSnapshot; filtered: MobileWorkspaceSnapshot }
  >()
  private syncEpoch: string | undefined
  private syncRevision = 0
  private readonly snapshotJson = new MobileSnapshotJsonEncoder()
  private readonly legacySnapshotJson = new MobileSnapshotJsonEncoder()
  private readonly devices = new Map<string, StoredDeviceRecord>()
  private readonly sockets = new Map<WebSocket, ClientSocket>()
  private readonly sends = new Map<string, PendingSend>()
  private readonly roomCreates = new Map<string, PendingRoomCreate>()
  private readonly decisionRequests = new Map<string, PendingDecision>()
  private readonly inFlightDecisions = new Map<
    string,
    { optionId: string; submissionDigest?: string; promise: Promise<MobileDecisionDecideResult> }
  >()
  /** In-memory negotiated capabilities per deviceId (from /pair, WS caps, or WS hello). */
  private readonly deviceNegotiatedCaps = new Map<string, Set<string>>()
  private readonly resolvedDecisions = new Map<string, { optionId: string; expiresAt: number }>()
  private readonly knownDecisionIds = new Map<string, number>()
  /** Metadata-only decisions recently pushed via live events, bridging the snapshot debounce window. */
  private readonly liveDecisionsById = new Map<string, { decision: MobileSyncedDecision; expiresAt: number }>()
  private readonly options: MobileSyncServerOptions
  private readonly hostLabel: string
  private readonly appVersion: string
  private readonly authLimiter: AuthFailureLimiter
  private readonly sessions: MobileSessionsHub
  readonly mcp: McpHub

  constructor(options: MobileSyncServerOptions = {}) {
    this.options = options
    this.authLimiter = new AuthFailureLimiter(options.authLimit)
    this.hostLabel = (options.hostName || hostname() || 'BotArk Desktop').replace(/\.local$/i, '')
    this.appVersion = options.appVersion || '0.8.0'
    this.latestSnapshot = {
      version: 1,
      updatedAtMs: Date.now(),
      hostName: this.hostLabel,
      selectedBotId: null,
      groups: [],
      bots: [],
      accounts: {},
      messages: {},
      approvals: {}
    }
    this.sessions = new MobileSessionsHub({
      onQuery: options.onQuery,
      onCommand: (command) => this.options.onCommand?.(command),
      snapshot: () => this.latestSnapshot,
      onChange: (change) => {
        if (change) this.broadcastLiveEvent({ type: 'interaction', ...change })
        this.emitState()
      }
    })
    this.mcp = new McpHub({
      store: options.mcpStore,
      confirmTtlMs: options.mcpConfirmTtlMs,
      limiter: new AuthFailureLimiter(options.authLimit),
      appVersion: this.appVersion,
      snapshot: () => this.latestSnapshot,
      query: (q) => this.options.onQuery?.(q) ?? Promise.resolve({ ok: false, status: 501, message: '电脑端不支持' }),
      send: (command) => this.queueSend('mcp', command, this.options.onSendMessage),
      command: (command) => this.options.onCommand?.(command),
      hostEntries: () => this.hostEntries,
      port: () => (this.server ? this.port : null),
      relay: () => this.options.getRelay?.(),
      onChange: () => {
        this.broadcastLiveEvent({ type: 'mcp', mcp: this.mcp.view() })
        this.emitState()
      }
    })
    this.loadDevicesFromDisk()
  }

  /** #94: a desktop click on an option / approval; whoever claims first wins. */
  claimInteraction(key: string, answer: string, label?: string): { won: boolean; record: InteractionRecord } {
    return this.sessions.claim(key, answer, 'desktop', label)
  }

  private loadDevicesFromDisk(): void {
    if (!this.options.storePath) return
    const file = readJsonFile<StoredDeviceFile>(
      this.options.storePath,
      { devices: [] },
      (raw) => Boolean(raw) && typeof raw === 'object' && Array.isArray((raw as StoredDeviceFile).devices)
    )
    this.devices.clear()
    for (const rec of file.devices) {
      if (rec?.deviceId && rec?.tokenHash) {
        this.devices.set(rec.deviceId, rec)
      }
    }
  }

  private persistDevicesToDisk(): void {
    if (!this.options.storePath) return
    writeJsonAtomic(this.options.storePath, { devices: [...this.devices.values()] }, 0o600)
  }

  private emitState(): void {
    this.options.onStateChange?.(this.getState())
  }

  private authenticateToken(rawToken: string | null | undefined): StoredDeviceRecord | null {
    const clean = (rawToken ?? '').trim()
    if (!clean) return null
    const hash = sha256Hex(clean)
    for (const rec of this.devices.values()) {
      if (safeEqualText(rec.tokenHash, hash)) {
        const now = Date.now()
        if (now - rec.lastSeenAtMs >= DEVICE_SEEN_UPDATE_MS) {
          rec.lastSeenAtMs = now
          this.persistDevicesToDisk()
        }
        return rec
      }
    }
    return null
  }

  private authenticateRequest(req: IncomingMessage): StoredDeviceRecord | null {
    const auth = req.headers['authorization'] || ''
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      return this.authenticateToken(auth.slice(7))
    }
    return null
  }

  private rotatePairingSecretsInternal(): void {
    this.pairToken = generateRandomToken(24)
    this.pairKey = generateAes256KeyBase64Url()
    this.pairExpiresAtMs = Date.now() + PAIR_TTL_MS
  }

  private get hosts(): string[] {
    return this.hostEntries.map((e) => e.host)
  }

  private discoverHosts(): MobileHostEntry[] {
    return this.options.discoverHosts?.() ?? discoverReachableHostEntries()
  }

  /**
   * Re-scan addresses; when the set changed (e.g. Tailscale came up), update the pairing state and
   * push a `hosts` event so paired phones learn the new address without re-pairing.
   */
  rescanHosts(): boolean {
    if (!this.server || !this.port) return false
    const next = this.discoverHosts()
    if (sameHostSet(this.hostEntries, next)) return false
    this.hostEntries = next
    this.broadcastLiveEvent(this.hostsEvent())
    this.emitState()
    return true
  }

  private hostsEvent(): MobileBridgeLiveEvent {
    return { type: 'hosts', hosts: this.hosts, entries: this.hostEntries.map((e) => ({ ...e })), port: this.port }
  }

  getState(): MobileSyncStateView {
    const connectedIds = new Set([...this.sockets.values()].map((client) => client.deviceId))
    const devices: PairedMobileDeviceView[] = [...this.devices.values()]
      .sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs)
      .map((d) => ({
        deviceId: d.deviceId,
        deviceName: d.deviceName,
        deviceModel: d.deviceModel,
        pairedAtMs: d.pairedAtMs,
        lastSeenAtMs: d.lastSeenAtMs,
        connected: connectedIds.has(d.deviceId)
      }))

    const running = Boolean(this.server && this.port)
    const fp = this.pairKey ? fingerprintFromKey(this.pairKey) : '--------'
    const pairUri =
      running && this.port && this.pairToken && this.pairKey && this.hostEntries.length > 0
        ? buildPairingUri({
            version: 1,
            hosts: this.hosts,
            port: this.port,
            token: this.pairToken,
            key: this.pairKey,
            name: this.hostLabel,
            fp
          })
        : null

    return {
      running,
      port: this.port,
      hosts: this.hosts,
      hostEntries: this.hostEntries.map((e) => ({ ...e })),
      primaryHost: this.hostEntries[0]?.host ?? null,
      hostName: this.hostLabel,
      fingerprint: fp,
      pairUri,
      pairExpiresAtMs: this.pairExpiresAtMs,
      includeDirectCredentials: this.includeDirectCredentials,
      devices,
      phoneViewing: this.sessions.phoneViewing(),
      interactions: this.sessions.ledger.view(),
      mcp: this.mcp.view(),
      ...(this.options.getRelay ? { relay: this.options.getRelay() } : {})
    }
  }

  start(): Promise<MobileSyncStateView> {
    return this.queueLifecycle(() => this.startListening())
  }

  stop(): Promise<MobileSyncStateView> {
    return this.queueLifecycle(() => this.stopListening())
  }

  private queueLifecycle(operation: () => Promise<MobileSyncStateView>): Promise<MobileSyncStateView> {
    const pending = this.lifecycle.then(operation)
    this.lifecycle = pending.catch(() => undefined)
    return pending
  }

  private async startListening(): Promise<MobileSyncStateView> {
    if (this.server && this.port) {
      this.hostEntries = this.discoverHosts()
      if (!this.pairToken || !this.pairExpiresAtMs || Date.now() > this.pairExpiresAtMs) {
        this.rotatePairingSecretsInternal()
      }
      this.emitState()
      return this.getState()
    }

    this.hostEntries = this.discoverHosts()
    this.rotatePairingSecretsInternal()

    const preferredPort = this.options.defaultPort ?? DEFAULT_PORT
    const srv = createServer((req, res) => {
      void this.handleHttp(req, res)
    })
    const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })

    srv.on('upgrade', (req, socket, head) => {
      if (this.server !== srv) {
        socket.destroy()
        return
      }
      try {
        const u = new URL(req.url || '/', 'http://localhost')
        if (u.pathname !== '/api/mobile/v1/ws') {
          socket.write('HTTP/1.1 404 Not Found\r\n\r\n')
          socket.destroy()
          return
        }
        // Lockout only blocks pairing; a bad token here still counts toward it.
        const ip = req.socket.remoteAddress
        const tokenFromQuery = u.searchParams.get('token')
        const device = this.authenticateRequest(req) ?? this.authenticateToken(tokenFromQuery)
        if (!device) {
          this.authLimiter.fail(ip)
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
          socket.destroy()
          return
        }
        const caps = requestCapabilities(req, u.searchParams.get('caps'))
        wss.handleUpgrade(req, socket, head, (ws) => {
          void this.connectSocket(ws, device.deviceId, clientViewFromCaps(caps))
        })
      } catch {
        socket.destroy()
      }
    })

    const listenOn = (p: number) =>
      new Promise<number>((resolve, reject) => {
        const onError = (err: Error) => {
          srv.off('listening', onListening)
          reject(err)
        }
        const onListening = () => {
          srv.off('error', onError)
          const addr = srv.address()
          resolve(typeof addr === 'object' && addr ? addr.port : p)
        }
        srv.once('error', onError)
        srv.once('listening', onListening)
        srv.listen(p, '0.0.0.0')
      })

    try {
      this.port = await listenOn(preferredPort)
    } catch {
      try {
        this.port = await listenOn(0)
      } catch (error) {
        wss.close()
        throw error
      }
    }

    this.server = srv
    this.wss = wss
    this.heartbeat = setInterval(() => {
      // Address refresh is GOXF's hostRescan timer below (#95), not this heartbeat.
      for (const [ws, client] of this.sockets) {
        if (ws.bufferedAmount >= MAX_WS_BUFFERED_BYTES) {
          this.dropSocket(ws)
          continue
        }
        if (ws.readyState !== WebSocket.OPEN) continue
        if (client.awaitingPong) {
          client.missedPongs += 1
          // Phones commonly sleep/background for >15s; only drop after 6 missed intervals (~90s).
          if (client.missedPongs >= 6) {
            this.dropSocket(ws)
            continue
          }
        }
        client.awaitingPong = true
        ws.ping(WS_HEARTBEAT_PAYLOAD, undefined, (error) => { if (error) this.dropSocket(ws) })
      }
    }, this.options.heartbeatIntervalMs ?? HEARTBEAT_INTERVAL_MS)
    this.heartbeat.unref()
    this.hostRescan = setInterval(() => this.rescanHosts(), this.options.hostRescanIntervalMs ?? HOST_RESCAN_INTERVAL_MS)
    this.hostRescan.unref()
    this.emitState()
    return this.getState()
  }

  private async stopListening(): Promise<MobileSyncStateView> {
    if (this.heartbeat) clearInterval(this.heartbeat)
    this.heartbeat = null
    if (this.hostRescan) clearInterval(this.hostRescan)
    this.hostRescan = null
    this.sockets.clear()
    if (this.wss) {
      for (const ws of this.wss.clients) ws.terminate()
      this.wss.close()
      this.wss = null
    }
    const server = this.server
    this.server = null
    this.port = null
    this.pairToken = null
    this.pairKey = null
    this.pairExpiresAtMs = null
    this.syncEpoch = undefined
    this.syncRevision = 0
    if (server) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      })
    }
    this.emitState()
    return this.getState()
  }

  rotatePairing(): MobileSyncStateView {
    this.hostEntries = this.discoverHosts()
    this.rotatePairingSecretsInternal()
    this.emitState()
    return this.getState()
  }

  setIncludeDirectCredentials(enabled: boolean): MobileSyncStateView {
    this.includeDirectCredentials = Boolean(enabled)
    this.emitState()
    return this.getState()
  }

  revokeDevice(deviceId: string): MobileSyncStateView {
    const cleanId = (deviceId ?? '').trim()
    if (cleanId === '*') {
      this.devices.clear()
      this.deviceNegotiatedCaps.clear()
    } else if (cleanId) {
      this.devices.delete(cleanId)
      this.deviceNegotiatedCaps.delete(cleanId)
    }
    for (const [ws, client] of this.sockets) {
      if (cleanId !== '*' && client.deviceId !== cleanId) continue
      this.sockets.delete(ws)
      ws.close(4001, 'Revoked')
    }
    this.sessions.forgetDevice(cleanId)
    this.persistDevicesToDisk()
    this.emitState()
    return this.getState()
  }

  updateSnapshot(
    snapshot: MobileWorkspaceSnapshot,
    publish = true,
    sync?: { epoch?: string; revision?: number }
  ): void {
    const nextDecisions = snapshot.decisions?.map((decision) => {
      const resolved = this.resolvedDecisions.get(decision.id)
      if (resolved && resolved.expiresAt > Date.now() && decision.status === 'pending') {
        return { ...decision, status: 'resolved' as const, resolvedOptionId: resolved.optionId }
      }
      return decision
    })
    this.latestSnapshot = {
      version: 1,
      updatedAtMs: Date.now(),
      hostName: this.hostLabel,
      selectedBotId: snapshot.selectedBotId,
      groups: snapshot.groups,
      bots: snapshot.bots,
      accounts: snapshot.accounts,
      messages: snapshot.messages,
      approvals: snapshot.approvals,
      ...(snapshot.rooms !== undefined ? { rooms: snapshot.rooms } : {}),
      ...(nextDecisions !== undefined ? { decisions: nextDecisions } : {})
    }
    this.syncEpoch = sync?.epoch
    this.syncRevision = sync?.revision ?? this.syncRevision + 1
    this.rememberKnownDecisions()
    if (publish) this.broadcastSnapshot()
  }

  applySnapshotPatch(patch: MobileWorkspaceSnapshotPatch): void {
    if (
      !patch ||
      typeof patch !== 'object' ||
      typeof patch.epoch !== 'string' ||
      !Number.isInteger(patch.baseRevision) ||
      !Number.isInteger(patch.revision) ||
      patch.revision <= patch.baseRevision
    ) {
      return
    }
    if (this.syncEpoch !== patch.epoch || this.syncRevision !== patch.baseRevision) {
      // The server restarted or missed a base snapshot; ask the renderer for a full resync.
      void this.options.refreshSnapshot?.()
      return
    }
    const applied = applyMobileSnapshotPatch(this.latestSnapshot, patch)
    const decisions = applied.decisions?.map((decision) => {
      const resolved = this.resolvedDecisions.get(decision.id)
      if (resolved && resolved.expiresAt > Date.now() && decision.status === 'pending') {
        return { ...decision, status: 'resolved' as const, resolvedOptionId: resolved.optionId }
      }
      return decision
    })
    this.latestSnapshot = {
      ...applied,
      hostName: this.hostLabel,
      updatedAtMs: Date.now(),
      ...(decisions !== undefined ? { decisions } : {})
    }
    this.syncRevision = patch.revision
    this.rememberKnownDecisions()
    this.broadcastSnapshot(decisions !== undefined && patch.decisions ? { ...patch, decisions } : patch)
  }

  private rememberKnownDecisions(): void {
    const now = Date.now()
    const expiresAt = now + RESOLVED_DECISION_TTL_MS
    for (const [id, exp] of this.knownDecisionIds) {
      if (exp <= now) this.knownDecisionIds.delete(id)
    }
    for (const decision of this.latestSnapshot.decisions ?? []) {
      this.knownDecisionIds.set(decision.id, expiresAt)
    }
    this.rememberLiveDecisions(this.latestSnapshot.decisions ?? [])
    for (const id of this.liveDecisionsById.keys()) {
      if ((this.latestSnapshot.decisions ?? []).some((d) => d.id === id)) {
        this.liveDecisionsById.delete(id)
      }
    }
    for (const [accountId, list] of Object.entries(this.latestSnapshot.approvals)) {
      const platformId = this.latestSnapshot.accounts[accountId]?.platformId ?? 'meta-muse'
      for (const approval of list) {
        this.knownDecisionIds.set(`approval:${platformId}:${accountId}:${approval.id}`, expiresAt)
        this.knownDecisionIds.set(`${platformId}:${accountId}:${approval.id}`, expiresAt)
        this.knownDecisionIds.set(`hermes:${accountId}:${approval.id}`, expiresAt)
        this.knownDecisionIds.set(`muse-sentinel:${accountId}:${approval.id}`, expiresAt)
      }
    }
    if (this.knownDecisionIds.size > MAX_DECISION_RECORDS * 2) {
      const excess = this.knownDecisionIds.size - MAX_DECISION_RECORDS * 2
      let removed = 0
      for (const id of this.knownDecisionIds.keys()) {
        this.knownDecisionIds.delete(id)
        if (++removed >= excess) break
      }
    }
  }

  private rememberLiveDecisions(decisions: readonly MobileSyncedDecision[]): void {
    const now = Date.now()
    const incomingIds = new Set(decisions.map((d) => d.id))
    for (const [id, entry] of this.liveDecisionsById) {
      if (entry.expiresAt <= now || !incomingIds.has(id)) this.liveDecisionsById.delete(id)
    }
    for (const decision of decisions) {
      if (decision.status !== 'pending' || this.resolvedDecisions.has(decision.id)) {
        this.liveDecisionsById.delete(decision.id)
        continue
      }
      this.liveDecisionsById.set(decision.id, { decision, expiresAt: now + RESOLVED_DECISION_TTL_MS })
    }
    while (this.liveDecisionsById.size > MAX_DECISION_RECORDS * 2) {
      const oldest = this.liveDecisionsById.keys().next().value
      if (oldest === undefined) break
      this.liveDecisionsById.delete(oldest)
    }
  }

  private rememberResolvedDecision(decisionId: string, optionId: string): void {
    const now = Date.now()
    this.resolvedDecisions.set(decisionId, { optionId, expiresAt: now + RESOLVED_DECISION_TTL_MS })
    if (!this.latestSnapshot.decisions) return
    let changed = false
    const decisions = this.latestSnapshot.decisions.map((decision) => {
      if (decision.id !== decisionId || decision.status === 'resolved') return decision
      changed = true
      return { ...decision, status: 'resolved' as const, resolvedOptionId: optionId }
    })
    if (changed) {
      this.latestSnapshot = { ...this.latestSnapshot, decisions }
      this.broadcastLiveEvent({ type: 'decisions', decisions })
    }
  }

  private evaluateDecisionRequest(
    decisionId: string,
    optionId: string,
    fallback?: { accountId?: string; approvalId?: string }
  ): MobileDecisionDecideResult | { ok: true; pending: MobileSyncedDecision } {
    const now = Date.now()
    for (const [id, entry] of this.resolvedDecisions) {
      if (entry.expiresAt <= now) this.resolvedDecisions.delete(id)
    }
    const remembered = this.resolvedDecisions.get(decisionId)
    if (remembered) {
      return remembered.optionId === optionId
        ? { ok: true, decisionId, optionId, status: 'resolved', alreadyResolved: true }
        : { ok: false, status: 409, code: 'already_resolved', message: 'Decision was already resolved with another option' }
    }

    let decision = (this.latestSnapshot.decisions ?? []).find((item) => item.id === decisionId)
    if (!decision) {
      const live = this.liveDecisionsById.get(decisionId)
      if (live && live.expiresAt > now) decision = live.decision
      else if (live) this.liveDecisionsById.delete(decisionId)
    }
    if (!decision && fallback?.accountId && fallback.approvalId) {
      const approval = this.latestSnapshot.approvals[fallback.accountId]?.find((a) => a.id === fallback.approvalId)
      if (approval) {
        const platformId = this.latestSnapshot.accounts[fallback.accountId]?.platformId ?? 'meta-muse'
        const rawOptions =
          approval.decisionOptionDetails?.map((o, index) => ({
            id: `${o.kind}${o.scope ? `:${o.scope}` : ''}` || `option_${index}`,
            label: o.label ?? o.kind,
            decision: o.kind
          })) ??
          approval.decisionOptions?.map((kind) => ({ id: kind, label: kind, decision: kind })) ??
          [
            { id: 'allow_once', label: 'Allow once', decision: 'allow_once' },
            { id: 'allow_session', label: 'Allow for this task', decision: 'allow_session' },
            { id: 'allow_always', label: 'Always allow', decision: 'allow_always' },
            { id: 'deny', label: 'Deny', decision: 'deny' }
          ]
        decision = {
          id: decisionId,
          source: platformId === 'hermes' ? 'hermes' : 'muse-sentinel',
          accountId: fallback.accountId,
          platformId,
          approvalId: approval.id,
          title: approval.title,
          createdAt: approval.createdAt ?? now,
          ...(approval.expiresAt !== undefined ? { expiresAt: approval.expiresAt } : {}),
          status: /^(?:timed_out|expired)$/i.test(approval.status)
            ? 'expired'
            : /^(?:approved|allowed|denied|rejected|cancelled|canceled|resolved|decided)$/i.test(approval.status)
              ? 'resolved'
              : 'pending',
          options: rawOptions
        }
      }
    }

    if (!decision) {
      if (this.knownDecisionIds.has(decisionId)) {
        return { ok: false, status: 409, code: 'already_resolved', message: 'Decision is no longer pending' }
      }
      return { ok: false, status: 404, code: 'unknown_decision', message: 'Decision not found on the desktop' }
    }
    if (decision.status === 'expired' || (typeof decision.expiresAt === 'number' && decision.expiresAt <= now)) {
      return { ok: false, status: 410, code: 'decision_expired', message: 'This decision has expired' }
    }
    if (decision.status === 'resolved') {
      return decision.resolvedOptionId === optionId
        ? { ok: true, decisionId, optionId, status: 'resolved', alreadyResolved: true }
        : { ok: false, status: 409, code: 'already_resolved', message: 'Decision was already resolved' }
    }
    if (!decision.options.some((option) => option.id === optionId)) {
      return { ok: false, status: 400, code: 'invalid_option', message: 'Option is not valid for this decision' }
    }
    return { ok: true, pending: decision }
  }

  private recordDeviceCapabilities(
    deviceId: string,
    caps: { supportsDecisions?: boolean; supportsSecretInput?: boolean }
  ): void {
    if (!deviceId) return
    let set = this.deviceNegotiatedCaps.get(deviceId)
    if (!set) {
      set = new Set()
      this.deviceNegotiatedCaps.set(deviceId, set)
    }
    if (caps.supportsDecisions) set.add(MOBILE_SYNC_DECISIONS_CAPABILITY)
    if (caps.supportsDecisions && caps.supportsSecretInput) set.add(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)
  }

  private async decideDecision(
    deviceId: string,
    decisionId: string,
    rawBody: unknown,
    fallback?: { accountId?: string; approvalId?: string }
  ): Promise<MobileDecisionDecideResult> {
    const parsed = validateMobileDecisionDecideInput(rawBody)
    if (!parsed.ok) {
      return { ok: false, status: 400, code: parsed.code, message: parsed.message }
    }
    const negotiated = this.deviceNegotiatedCaps.get(deviceId)
    if (!negotiated?.has(MOBILE_SYNC_DECISIONS_CAPABILITY)) {
      return { ok: false, status: 400, code: 'unavailable', message: 'This device has not negotiated decisions-v1' }
    }
    const { optionId, secretValue, secretScope, clientRequestId } = parsed
    const now = Date.now()
    for (const [id, entry] of this.decisionRequests) {
      if (entry.expiresAt <= now) this.decisionRequests.delete(id)
    }
    // Transient in-memory digest only: the plaintext value is never persisted or logged.
    const submissionDigest =
      secretValue !== undefined ? sha256Hex(JSON.stringify([optionId, secretValue, secretScope ?? null])) : undefined
    const fingerprint = sha256Hex(JSON.stringify([decisionId, optionId, secretScope ?? null, submissionDigest ?? null]))
    const key = clientRequestId ? JSON.stringify([deviceId, clientRequestId]) : undefined
    if (key) {
      const previous = this.decisionRequests.get(key)
      if (previous) {
        return previous.fingerprint === fingerprint
          ? this.waitForDecisionAcknowledgment(previous)
          : { ok: false, status: 409, code: 'duplicate_request', message: 'Request ID is already in use' }
      }
    }

    const evaluated = this.evaluateDecisionRequest(decisionId, optionId, fallback)
    if (!('pending' in evaluated)) return evaluated
    const pendingDecision = evaluated.pending
    const input = pendingDecision.secretInput
    const isSecretReplace = optionId === 'replace'
    const isSecretFill = optionId === 'fill' || isSecretReplace
    if (secretValue !== undefined || secretScope !== undefined || isSecretFill) {
      if (!input) {
        return { ok: false, status: 400, code: 'invalid_request', message: 'This decision does not accept a secret value' }
      }
      if (!negotiated.has(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)) {
        return { ok: false, status: 400, code: 'unavailable', message: 'Update the mobile app to submit secrets securely' }
      }
      const validSecretOption = isSecretReplace
        ? input.kind === 'allow' && input.delivery === 'vault'
        : optionId === 'fill' && input.kind === 'fill'
      if (!validSecretOption) {
        return { ok: false, status: 400, code: 'invalid_request', message: 'Secret value is only valid for fill or replace submissions' }
      }
      if (secretValue === undefined) {
        return { ok: false, status: 400, code: 'invalid_request', message: 'Secret value is required' }
      }
      if (secretScope !== undefined && (isSecretReplace || !input.allowsScope)) {
        return { ok: false, status: 400, code: 'invalid_request', message: 'This secret request does not accept a scope' }
      }
    }
    if (input && optionId !== 'cancel' && optionId !== input.kind && !(input.kind === 'allow' && isSecretReplace)) {
      return { ok: false, status: 400, code: 'invalid_option', message: 'Option is not valid for this secret request' }
    }
    if (input?.locked && optionId !== 'cancel') {
      return { ok: false, status: 503, code: 'unavailable', message: 'The DS Bot secrets store is locked' }
    }
    if (input?.readOnly) {
      return { ok: false, status: 503, code: 'unavailable', message: 'DS Bot is currently read-only' }
    }
    const dispatch = this.options.onDecideDecision
    if (!dispatch) {
      return { ok: false, status: 503, code: 'unavailable', message: 'Desktop is unavailable' }
    }
    const command: MobileDecisionDecideCommand = {
      deviceId,
      decisionId,
      accountId: pendingDecision.accountId || fallback?.accountId || '',
      ...(pendingDecision.approvalId ?? fallback?.approvalId
        ? { approvalId: pendingDecision.approvalId ?? fallback?.approvalId }
        : {}),
      ...(pendingDecision.platformId ? { platformId: pendingDecision.platformId } : {}),
      optionId,
      ...(isSecretFill && secretValue !== undefined ? { secretValue } : {}),
      ...(isSecretFill && secretScope !== undefined ? { secretScope } : {}),
      ...(clientRequestId !== undefined ? { clientRequestId } : {})
    }

    const settleKeyedEntry = (entry: PendingDecision, entryKey: string, result: MobileDecisionDecideResult) => {
      if (result.ok || result === MOBILE_DECISION_DECIDE_UNCONFIRMED || result.status === 409 || result.status === 410) {
        entry.result = result
        entry.expiresAt = Date.now() + SEND_RETRY_TTL_MS
      } else {
        this.decisionRequests.delete(entryKey)
      }
      for (const waiter of entry.waiters) waiter(result)
    }

    const ensureKeyedEntry = (entryKey: string): PendingDecision => {
      const existing = this.decisionRequests.get(entryKey)
      if (existing) return existing
      if (this.decisionRequests.size >= MAX_DECISION_RECORDS) {
        const oldest = this.decisionRequests.keys().next().value
        if (oldest !== undefined) this.decisionRequests.delete(oldest)
      }
      const created: PendingDecision = { fingerprint, waiters: new Set(), expiresAt: Infinity }
      this.decisionRequests.set(entryKey, created)
      return created
    }

    // Per-decision lock across devices and requestIds: coalesce identical submissions
    // (same option and, for secret fills, same transient digest) and reject conflicts with 409.
    const inFlight = this.inFlightDecisions.get(decisionId)
    if (inFlight) {
      if (inFlight.optionId !== optionId || inFlight.submissionDigest !== submissionDigest) {
        return {
          ok: false,
          status: 409,
          code: 'already_resolved',
          message: 'Decision is already being resolved with another submission'
        }
      }
      if (!key) return inFlight.promise
      const entry = ensureKeyedEntry(key)
      if (entry.result || entry.waiters.size > 0) return this.waitForDecisionAcknowledgment(entry)
      void inFlight.promise.then((result) => settleKeyedEntry(entry, key, result))
      return this.waitForDecisionAcknowledgment(entry)
    }

    const startDispatch = (): Promise<MobileDecisionDecideResult> => {
      const promise = Promise.resolve()
        .then(() => dispatch(command))
        .catch((): MobileDecisionDecideResult => MOBILE_DECISION_DECIDE_UNCONFIRMED)
        .then((result) => {
          if (result.ok) this.rememberResolvedDecision(decisionId, optionId)
          return result
        })
      this.inFlightDecisions.set(decisionId, {
        optionId,
        ...(submissionDigest !== undefined ? { submissionDigest } : {}),
        promise
      })
      const cleanup = () => {
        if (this.inFlightDecisions.get(decisionId)?.promise === promise) {
          this.inFlightDecisions.delete(decisionId)
        }
      }
      void promise.then(cleanup, cleanup)
      return promise
    }

    if (!key) {
      return startDispatch()
    }

    const entry = ensureKeyedEntry(key)
    void startDispatch().then((result) => settleKeyedEntry(entry, key, result))
    return this.waitForDecisionAcknowledgment(entry)
  }

  private waitForDecisionAcknowledgment(entry: PendingDecision): Promise<MobileDecisionDecideResult> {
    if (entry.result) return Promise.resolve(entry.result)
    return new Promise((resolve) => {
      const finish = (result: MobileDecisionDecideResult) => {
        clearTimeout(timer)
        entry.waiters.delete(finish)
        resolve(result)
      }
      const timer = setTimeout(
        () => finish(MOBILE_DECISION_DECIDE_UNCONFIRMED), this.options.sendAckTimeoutMs ?? SEND_ACK_TIMEOUT_MS
      )
      entry.waiters.add(finish)
    })
  }

  private filterSnapshotForClient(
    source: MobileWorkspaceSnapshot,
    supportsOrcaPlatform: boolean,
    supportsDecisions: boolean,
    supportsSecretInput = false
  ): MobileWorkspaceSnapshot {
    if (supportsOrcaPlatform && supportsDecisions && supportsSecretInput) return source
    const kind = `${supportsOrcaPlatform ? 'orca' : 'no-orca'}:${supportsDecisions ? (supportsSecretInput ? 'secrets' : 'decisions') : 'legacy'}`
    const cached = this.filteredSnapshotCache.get(kind)
    if (cached?.source === source) return cached.filtered
    let filtered = supportsOrcaPlatform ? source : stripOrcaFromMobileSnapshot(source)
    if (!supportsDecisions) filtered = stripDecisionsFromMobileSnapshot(filtered)
    else if (!supportsSecretInput) filtered = stripSecretInputFromMobileSnapshot(filtered)
    this.filteredSnapshotCache.set(kind, { source, filtered })
    return filtered
  }

  /**
   * The snapshot a client can decode: Orca only with `orca-platform-v1`, decisions only with
   * `decisions-v1` and secret-input metadata only with `secret-input-v1` (upstream, cached in
   * filterSnapshotForClient); gemini/external only with `open-platforms` and #94 widgets only
   * with `sessions-widgets` (GOXF).
   */
  private snapshotForClient(view: ClientView, source: MobileWorkspaceSnapshot = this.latestSnapshot): MobileWorkspaceSnapshot {
    let snapshot = this.filterSnapshotForClient(source, view.supportsOrcaPlatform, view.supportsDecisions, view.supportsSecretInput)
    if (!view.openPlatforms) snapshot = legacyMobileSnapshot(snapshot)
    return view.sessions ? this.sessions.decorate(snapshot) : withoutSessionsWidgets(snapshot)
  }

  /** Full-snapshot frame for one client (revision only for patch-capable clients, as before). */
  private encodeSnapshotForClient(client: ClientSocket): string {
    const encoder = client.supportsDecisions ? this.snapshotJson : this.legacySnapshotJson
    return encoder.encodeSnapshotEvent(
      this.snapshotForClient(client),
      client.supportsSnapshotPatch ? this.syncRevision : undefined,
      serverCapabilitiesForMobileClient(client)
    )
  }

  private broadcastSnapshot(patch?: MobileWorkspaceSnapshotPatch): void {
    const encodedByClientKind = new Map<string, OutboundFrame>()
    for (const [ws, client] of this.sockets) {
      if (!client.ready) continue
      // Clients without the Orca capability always get a full filtered
      // snapshot: a patch could reintroduce Orca bots/accounts/messages
      // their closed platform enum cannot decode.
      if (client.supportsSnapshotPatch && client.supportsOrcaPlatform && patch) {
        const kind = client.supportsDecisions ? (client.supportsSecretInput ? 'patch:secrets' : 'patch:decisions') : 'patch:legacy'
        let patchEncoded = encodedByClientKind.get(kind)
        if (patchEncoded === undefined) {
          const basePatch = client.supportsDecisions ? patch : stripDecisionsFromMobileSnapshotPatch(patch)
          const outgoing = client.supportsSecretInput ? basePatch : stripSecretInputFromMobileSnapshotPatch(basePatch)
          patchEncoded = { text: JSON.stringify({ type: 'snapshot_patch', patch: outgoing }) }
          encodedByClientKind.set(kind, patchEncoded)
        }
        this.sendWs(ws, patchEncoded)
      } else {
        // clientViewKey covers orca / open-platforms / sessions / room-create / decisions / secret input.
        const kind = `${clientViewKey(client)}:${client.supportsSnapshotPatch ? 'versioned' : 'plain'}`
        let encoded = encodedByClientKind.get(kind)
        if (encoded === undefined) {
          encoded = { text: this.encodeSnapshotForClient(client) }
          encodedByClientKind.set(kind, encoded)
        }
        this.sendWs(ws, encoded)
      }
    }
  }

  private isOrcaBot(botId: string): boolean {
    const bots = this.latestSnapshot.bots
    if (this.botPlatformsRef !== bots) {
      this.botPlatformById.clear()
      for (const bot of bots) {
        if (!this.botPlatformById.has(bot.id)) this.botPlatformById.set(bot.id, bot.platformId)
      }
      this.botPlatformsRef = bots
    }
    return this.botPlatformById.get(botId) === 'orca'
  }

  private isOrcaAccount(accountId: string): boolean {
    return this.latestSnapshot.accounts[accountId]?.platformId === 'orca'
  }

  /** True when a live event belongs to an Orca bot/account in the latest snapshot. */
  private isOrcaLiveEvent(event: MobileBridgeLiveEvent): boolean {
    switch (event.type) {
      case 'message_delta':
        return this.isOrcaBot(event.botId) || this.isOrcaAccount(event.accountId)
      case 'message':
        return (
          this.isOrcaBot(event.botId) ||
          this.isOrcaBot(event.message.botId) ||
          this.isOrcaAccount(event.message.accountId)
        )
      case 'typing':
        return this.isOrcaBot(event.botId)
      case 'status':
      case 'approvals':
        return this.isOrcaAccount(event.accountId)
      case 'decisions':
        if (event.decisions.length === 0) return false
        return event.decisions.every((decision) => {
          if (decision.source === 'internal' && !decision.accountId && !decision.botId) return false
          return (
            this.isOrcaAccount(decision.accountId) ||
            (decision.botId
              ? this.isOrcaBot(decision.botId)
              : decision.source !== 'internal' && decision.platformId === 'orca')
          )
        })
      case 'snapshot':
      case 'snapshot_patch':
        return false
      default:
        // GOXF events (hosts / interaction / mcp) carry no Orca bot or account.
        return false
    }
  }

  private filterLiveDecisions(
    decisions: readonly MobileSyncedDecision[],
    supportsOrcaPlatform: boolean,
    supportsSecretInput = true
  ): MobileSyncedDecision[] {
    const orcaFiltered = supportsOrcaPlatform
      ? (decisions as MobileSyncedDecision[])
      : decisions.filter((decision) => {
          if (decision.accountId && this.isOrcaAccount(decision.accountId)) return false
          if (decision.botId && this.isOrcaBot(decision.botId)) return false
          return decision.source === 'internal' || decision.platformId !== 'orca'
        })
    return supportsSecretInput ? orcaFiltered : stripSecretInputFromDecisionList(orcaFiltered)
  }

  broadcastLiveEvent(event: MobileBridgeLiveEvent): void {
    if (event.type === 'decisions') this.rememberLiveDecisions(event.decisions)
    const encodedByKind = new Map<string, OutboundFrame>()
    let orcaEvent: boolean | undefined
    for (const [ws, client] of this.sockets) {
      if (!client.ready) continue
      // GOXF: #94 interactions only to sessions-widgets clients, #96 mcp only to mcp-control clients.
      if ((event.type === 'interaction' && !client.sessions) || (event.type === 'mcp' && !client.mcp)) continue
      if (event.type === 'decisions' && !client.supportsDecisions) continue
      if (event.type === 'snapshot_patch') {
        // Same rule as broadcastSnapshot: patches only for clients that decode the full snapshot.
        if (!client.supportsSnapshotPatch || !client.supportsOrcaPlatform) continue
      } else if (!client.supportsOrcaPlatform && (orcaEvent ??= this.isOrcaLiveEvent(event))) {
        continue
      }
      if (event.type === 'snapshot') {
        const kind = clientViewKey(client)
        let encoded = encodedByKind.get(kind)
        if (encoded === undefined) {
          const capabilities = serverCapabilitiesForMobileClient(client)
          encoded = {
            text: JSON.stringify({
              ...event,
              snapshot: this.snapshotForClient(client, event.snapshot),
              ...(capabilities ? { capabilities } : {})
            })
          }
          encodedByKind.set(kind, encoded)
        }
        this.sendWs(ws, encoded)
        continue
      }
      if (event.type === 'snapshot_patch' && (!client.supportsDecisions || !client.supportsSecretInput)) {
        const patchKind = !client.supportsDecisions ? 'patch:legacy' : 'patch:no-secrets'
        let encoded = encodedByKind.get(patchKind)
        if (encoded === undefined) {
          const basePatch = client.supportsDecisions ? event.patch : stripDecisionsFromMobileSnapshotPatch(event.patch)
          const outgoing = client.supportsSecretInput ? basePatch : stripSecretInputFromMobileSnapshotPatch(basePatch)
          encoded = { text: JSON.stringify({ ...event, patch: outgoing }) }
          encodedByKind.set(patchKind, encoded)
        }
        this.sendWs(ws, encoded)
        continue
      }
      if (event.type === 'approvals' && !client.supportsDecisions) {
        let encoded = encodedByKind.get('approvals:legacy')
        if (encoded === undefined) {
          encoded = { text: JSON.stringify({ ...event, pending: stripDecisionsFromApprovalList(event.pending) }) }
          encodedByKind.set('approvals:legacy', encoded)
        }
        this.sendWs(ws, encoded)
        continue
      }
      if (event.type === 'decisions') {
        const kind = `${client.supportsOrcaPlatform ? 'decisions:orca' : 'decisions:no-orca'}:${
          client.supportsSecretInput ? 'secrets' : 'no-secrets'
        }`
        let encoded = encodedByKind.get(kind)
        if (encoded === undefined) {
          encoded = {
            text: JSON.stringify({
              ...event,
              decisions: this.filterLiveDecisions(event.decisions, client.supportsOrcaPlatform, client.supportsSecretInput)
            })
          }
          encodedByKind.set(kind, encoded)
        }
        this.sendWs(ws, encoded)
        continue
      }
      let encoded = encodedByKind.get('event')
      if (encoded === undefined) {
        encoded = { text: JSON.stringify(event) }
        encodedByKind.set('event', encoded)
      }
      this.sendWs(ws, encoded)
    }
  }

  private async connectSocket(
    ws: WebSocket,
    deviceId: string,
    view: ClientView & { supportsSnapshotPatch?: boolean; mcp?: boolean } = LEGACY_CLIENT_VIEW
  ): Promise<void> {
    // GOXF: patches are diffed on the full snapshot, so only clients that decode every
    // platform and #94 widgets take them; the others keep getting their filtered full snapshot.
    const client: ClientSocket = {
      deviceId,
      openPlatforms: view.openPlatforms,
      sessions: view.sessions,
      mcp: Boolean(view.mcp),
      ready: false,
      awaitingPong: false,
      missedPongs: 0,
      supportsSnapshotPatch: Boolean(view.supportsSnapshotPatch) && view.openPlatforms && view.sessions,
      supportsOrcaPlatform: Boolean(view.supportsOrcaPlatform),
      supportsRoomCreate: Boolean(view.supportsRoomCreate),
      supportsDecisions: Boolean(view.supportsDecisions),
      supportsSecretInput: Boolean(view.supportsDecisions && view.supportsSecretInput)
    }
    this.recordDeviceCapabilities(deviceId, client)
    ws.on('error', () => this.dropSocket(ws))
    ws.on('close', () => {
      if (!this.sockets.delete(ws)) return
      if (![...this.sockets.values()].some((c) => c.deviceId === deviceId)) this.sessions.forgetDevice(deviceId)
      this.emitState()
    })
    ws.on('pong', (payload) => {
      if (payload.toString() === WS_HEARTBEAT_PAYLOAD) {
        client.awaitingPong = false
        client.missedPongs = 0
      }
    })
    ws.on('message', (raw) => {
      if (!this.sockets.has(ws)) return
      // Any inbound traffic proves the phone is alive (some clients answer app-level ping only).
      client.awaitingPong = false
      client.missedPongs = 0
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; capabilities?: unknown }
        if (msg?.type === 'ping') {
          this.sendWs(ws, { text: JSON.stringify({ type: 'pong', ts: Date.now() }) })
        } else if (msg?.type === 'hello' && Array.isArray(msg.capabilities)) {
          // Capability upgrade after connect: resend a full snapshot in the
          // newly negotiated form (with Orca and/or a patch revision).
          let upgraded = false
          if (
            msg.capabilities.includes(MOBILE_SYNC_SNAPSHOT_PATCH_CAPABILITY) &&
            !client.supportsSnapshotPatch &&
            client.openPlatforms &&
            client.sessions
          ) {
            client.supportsSnapshotPatch = true
            upgraded = true
          }
          if (
            msg.capabilities.includes(MOBILE_SYNC_ORCA_PLATFORM_CAPABILITY) &&
            !client.supportsOrcaPlatform
          ) {
            client.supportsOrcaPlatform = true
            upgraded = true
          }
          if (
            msg.capabilities.includes(MOBILE_SYNC_ROOM_CREATE_CAPABILITY) &&
            !client.supportsRoomCreate
          ) {
            client.supportsRoomCreate = true
            upgraded = true
          }
          if (
            msg.capabilities.includes(MOBILE_SYNC_DECISIONS_CAPABILITY) &&
            !client.supportsDecisions
          ) {
            client.supportsDecisions = true
            upgraded = true
          }
          if (
            client.supportsDecisions &&
            msg.capabilities.includes(MOBILE_SYNC_SECRET_INPUT_CAPABILITY) &&
            !client.supportsSecretInput
          ) {
            client.supportsSecretInput = true
            upgraded = true
          }
          if (upgraded) this.recordDeviceCapabilities(client.deviceId, client)
          if (upgraded && client.ready) {
            this.sendWs(ws, { text: this.encodeSnapshotForClient(client) })
          }
        }
      } catch {
        /* ignore malformed client ping */
      }
    })
    // TCP keepalive so a vanished mobile NAT entry is detected even without app traffic.
    try {
      const rawSocket = (ws as unknown as { _socket?: import('node:net').Socket })._socket
      rawSocket?.setKeepAlive(true, 20_000)
      rawSocket?.setNoDelay?.(true)
    } catch {
      /* ignore */
    }
    this.sockets.set(ws, client)
    try {
      const device = this.devices.get(deviceId)
      if (device) {
        device.lastSeenAtMs = Date.now()
        this.persistDevicesToDisk()
      }
      this.emitState()
      await this.options.refreshSnapshot?.()
      if (this.sockets.get(ws) !== client) return
      client.ready = true
      this.sendWs(ws, { text: this.encodeSnapshotForClient(client) })
      this.sendWs(ws, { text: JSON.stringify(this.hostsEvent()) })
      if (client.mcp) this.sendWs(ws, { text: JSON.stringify({ type: 'mcp', mcp: this.mcp.view() }) })
    } catch {
      this.dropSocket(ws)
    }
  }

  private dropSocket(ws: WebSocket): void {
    const removed = this.sockets.delete(ws)
    ws.terminate()
    if (removed) this.emitState()
  }

  private sendWs(ws: WebSocket, frame: OutboundFrame): void {
    if (ws.readyState !== WebSocket.OPEN) return
    const bytes = (frame.bytes ??= Buffer.from(sanitizeMobileSyncJson(frame.text), 'utf8'))
    // A snapshot can include large inline files. Allow one large frame while
    // the write queue is empty and enforce the cap on subsequent queued data.
    const queued = ws.bufferedAmount
    if (queued > 0 && queued + bytes.byteLength >= MAX_WS_BUFFERED_BYTES) {
      this.dropSocket(ws)
      return
    }
    try {
      ws.send(bytes, { binary: false }, (error) => { if (error) this.dropSocket(ws) })
    } catch {
      this.dropSocket(ws)
    }
  }

  /**
   * Build an AES-256-GCM encrypted offline transfer bundle (`.botark-sync`)
   * so users can AirDrop it directly to BotArk iOS without even needing the same Wi-Fi LAN.
   */
  createOfflineEncryptedBundle(): { bundleJson: string; transferKey: string; fingerprint: string } {
    const transferKey = generateAes256KeyBase64Url()
    const fp = fingerprintFromKey(transferKey)
    const directCredentials = this.includeDirectCredentials
      ? (this.options.getDirectCredentials?.() ?? [])
      : []
    const innerPayload = JSON.stringify({
      version: 1,
      exportedAtMs: Date.now(),
      hostName: this.hostLabel,
      // No capability handshake on bundle import: the most conservative view (no Orca,
      // no gemini/external, no #94 widgets) so every companion build can decode it.
      snapshot: this.snapshotForClient(LEGACY_CLIENT_VIEW),
      directCredentials
    })
    const ciphertext = encryptAesGcmCombined(innerPayload, transferKey)
    const outer = {
      format: 'botark-sync-v1',
      cipher: 'AES-256-GCM',
      hostName: this.hostLabel,
      fingerprint: fp,
      exportedAtMs: Date.now(),
      payload: ciphertext
    }
    return {
      bundleJson: JSON.stringify(outer, null, 2),
      transferKey,
      fingerprint: fp
    }
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method || 'GET').toUpperCase()
    let pathname = '/'
    let searchParams = new URLSearchParams()
    try {
      const url = new URL(req.url || '/', 'http://localhost')
      pathname = url.pathname
      searchParams = url.searchParams
    } catch {
      sendJson(res, 400, { ok: false, message: 'Bad URL' })
      return
    }

    try {
      if (this.mcp.isMcpPath(pathname)) return await this.mcp.handleMcp(req, res)
      if (method === 'GET' && (pathname === '/' || pathname === '/pair')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        })
        res.end(`<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>BotArk Mobile Sync</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#0d1117;color:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center}
.card{max-width:360px;background:#161b22;border:1px solid #30363d;border-radius:20px;padding:28px}</style></head><body><div class="card">
<h2>BotArk Mobile Sync is running</h2>
<p>To pair a phone, open Mobile Sync in BotArk Desktop settings. Scan the pairing QR code from the BotArk mobile app.</p>
</div></body></html>`)
        return
      }

      if (method === 'GET' && pathname === '/api/mobile/v1/ping') {
        const pingCaps = requestCapabilities(req, searchParams.get('caps'))
        sendJson(res, 200, {
          ok: true,
          app: 'botark',
          version: this.appVersion,
          hostName: this.hostLabel,
          fp: this.pairKey ? fingerprintFromKey(this.pairKey) : '',
          capabilities: [
            MOBILE_SYNC_ROOM_CREATE_CAPABILITY,
            ...(pingCaps.has(MOBILE_SYNC_DECISIONS_CAPABILITY) ? [MOBILE_SYNC_DECISIONS_CAPABILITY] : [])
          ]
        })
        return
      }

      // Failed pairing-code / device-token checks count toward a lockout that only blocks /pair;
      // paired devices with a valid token keep working while it is active.
      const ip = req.socket.remoteAddress

      if (method === 'POST' && pathname === '/api/mobile/v1/pair') {
        const retryAfter = this.authLimiter.retryAfterSec(ip)
        if (retryAfter > 0) {
          res.setHeader('Retry-After', String(retryAfter))
          sendJson(res, 429, { ok: false, message: AUTH_LOCKED_MESSAGE })
          return
        }
        const body = await readJsonBody(req)
        const token = typeof body['pairToken'] === 'string' ? body['pairToken'].trim() : ''
        if (
          !this.pairToken ||
          !this.pairKey ||
          !this.pairExpiresAtMs ||
          Date.now() > this.pairExpiresAtMs ||
          !safeEqualText(token, this.pairToken)
        ) {
          this.authLimiter.fail(ip)
          sendJson(res, 401, { ok: false, message: '配对码无效或已过期，请在电脑端刷新二维码重试' })
          return
        }

        const prefix = String(body.deviceModel || '').toLowerCase().includes('android') ? 'and' : 'ios'
        const deviceId = `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`
        const deviceToken = generateRandomToken(32)
        const deviceName =
          typeof body['deviceName'] === 'string' && body['deviceName'].trim()
            ? body['deviceName'].trim().slice(0, 64)
            : 'iPhone'
        const deviceModel =
          typeof body['deviceModel'] === 'string' && body['deviceModel'].trim()
            ? body['deviceModel'].trim().slice(0, 64)
            : 'iOS'

        const now = Date.now()
        this.devices.set(deviceId, {
          deviceId,
          deviceName,
          deviceModel,
          tokenHash: sha256Hex(deviceToken),
          pairedAtMs: now,
          lastSeenAtMs: now
        })
        this.persistDevicesToDisk()

        // Encrypt direct-connect Hermes credentials with the ephemeral QR AES-256-GCM key when allowed
        let directCredentialsEnc: string | undefined
        if (this.includeDirectCredentials) {
          const creds = this.options.getDirectCredentials?.() ?? []
          if (creds.length > 0) {
            directCredentialsEnc = encryptAesGcmCombined(JSON.stringify(creds), this.pairKey)
          }
        }

        const fp = fingerprintFromKey(this.pairKey)
        // Rotate pairing token immediately after successful single-use pairing!
        this.rotatePairingSecretsInternal()
        this.emitState()

        await this.options.refreshSnapshot?.()
        if (!this.devices.has(deviceId)) {
          sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
          return
        }
        // Include Orca only when the pairing client advertised it via
        // `?caps=orca-platform-v1` (or a `capabilities` body field); older
        // builds send neither and get the filtered snapshot they can decode.
        const pairCaps = requestCapabilities(req, searchParams.get('caps'))
        if (Array.isArray(body['capabilities'])) {
          for (const cap of body['capabilities']) {
            if (typeof cap === 'string') pairCaps.add(cap.trim())
          }
        }
        this.recordDeviceCapabilities(deviceId, {
          supportsDecisions: pairCaps.has(MOBILE_SYNC_DECISIONS_CAPABILITY),
          supportsSecretInput: pairCaps.has(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)
        })
        const serverCaps = serverCapabilitiesForMobileClient({
          supportsRoomCreate: pairCaps.has(MOBILE_SYNC_ROOM_CREATE_CAPABILITY),
          supportsDecisions: pairCaps.has(MOBILE_SYNC_DECISIONS_CAPABILITY),
          supportsSecretInput: pairCaps.has(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)
        })
        sendJson(res, 200, {
          ok: true,
          deviceId,
          deviceToken,
          hostName: this.hostLabel,
          fp,
          snapshot: this.snapshotForClient(clientViewFromCaps(pairCaps)),
          ...(serverCaps ? { capabilities: serverCaps } : {}),
          ...(directCredentialsEnc ? { directCredentialsEnc } : {})
        })
        return
      }

      // All endpoints below require an authenticated paired device Bearer token
      const device = this.authenticateRequest(req)
      if (!device) {
        this.authLimiter.fail(ip)
        sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
        return
      }
      if (method === 'GET' && pathname === '/api/mobile/v1/snapshot') {
        await this.options.refreshSnapshot?.()
        if (this.devices.has(device.deviceId)) {
          // Caps from `?caps=` (upstream), the X-BotArk-Capabilities header (upstream) and the
          // X-BotArk-Caps header (GOXF); none = safe filtered default.
          const caps = requestCapabilities(req, searchParams.get('caps'))
          this.recordDeviceCapabilities(device.deviceId, {
            supportsDecisions: caps.has(MOBILE_SYNC_DECISIONS_CAPABILITY),
            supportsSecretInput: caps.has(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)
          })
          const serverCaps = serverCapabilitiesForMobileClient({
            supportsRoomCreate: caps.has(MOBILE_SYNC_ROOM_CREATE_CAPABILITY),
            supportsDecisions: caps.has(MOBILE_SYNC_DECISIONS_CAPABILITY),
            supportsSecretInput: caps.has(MOBILE_SYNC_SECRET_INPUT_CAPABILITY)
          })
          sendJson(res, 200, {
            ok: true,
            snapshot: this.snapshotForClient(clientViewFromCaps(caps)),
            ...(serverCaps ? { capabilities: serverCaps } : {})
          })
        } else {
          sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
        }
        return
      }

      const sendMatch = /^\/api\/mobile\/v1\/bots\/([^/]+)\/send$/.exec(pathname)
      if (method === 'POST' && sendMatch) {
        const botId = decodeURIComponent(sendMatch[1]!)
        const body = await readJsonBody(req, MAX_SEND_BODY_BYTES)
        if (!this.devices.has(device.deviceId) || !this.server) {
          sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
          return
        }
        const text = typeof body['text'] === 'string' ? body['text'].trim() : ''
        const rawAttachments = Array.isArray(body['attachments']) ? body['attachments'] : []
        const attachments: NonNullable<MobileSendCommand['attachments']> = []
        for (const item of rawAttachments.slice(0, 6)) {
          if (!item || typeof item !== 'object') continue
          const rec = item as Record<string, unknown>
          const name = typeof rec['name'] === 'string' && rec['name'].trim() ? rec['name'].trim() : 'attachment'
          const mimeType =
            typeof rec['mimeType'] === 'string' && rec['mimeType'].trim()
              ? rec['mimeType'].trim()
              : 'application/octet-stream'
          const dataUrl = typeof rec['dataUrl'] === 'string' ? rec['dataUrl'].trim() : ''
          if (!dataUrl.startsWith('data:')) continue
          const size = typeof rec['size'] === 'number' && Number.isFinite(rec['size']) ? rec['size'] : undefined
          attachments.push({ name, mimeType, dataUrl, size })
        }
        if (!text && attachments.length === 0) {
          sendJson(res, 400, { ok: false, message: 'Message text or attachment is required' })
          return
        }
        const id = body['clientMessageId']
        if (id !== undefined && (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
          sendJson(res, 400, { ok: false, message: 'Invalid client message ID' })
          return
        }
        const result = await this.queueSend(
          device.deviceId,
          {
            botId,
            text,
            clientMessageId: id ?? `mobile_${randomUUID()}`,
            ...(attachments.length > 0 ? { attachments } : {}),
            ...readReply(body)
          },
          this.options.onSendMessage
        )
        if (!result.ok) {
          sendJson(res, result.status, { ok: false, message: result.message })
        } else {
          sendJson(res, 200, { ok: true, messageId: result.messageId, acceptedAt: Date.now() })
        }
        return
      }

      const stopMatch = /^\/api\/mobile\/v1\/bots\/([^/]+)\/stop$/.exec(pathname)
      if (method === 'POST' && stopMatch) {
        const botId = decodeURIComponent(stopMatch[1]!)
        this.options.onCommand?.({ kind: 'stopGeneration', botId })
        sendJson(res, 200, { ok: true })
        return
      }

      if (method === 'POST' && pathname === '/api/mobile/v1/rooms') {
        if (!this.devices.has(device.deviceId) || !this.server) {
          sendJson(res, 401, { ok: false, code: 'unavailable', message: '设备未授权或已被电脑端移除' })
          return
        }
        let rawBody: Record<string, unknown>
        try {
          rawBody = await readJsonBody(req)
        } catch (error) {
          sendJson(res, 400, {
            ok: false,
            code: 'invalid_request',
            message: error instanceof Error ? error.message : 'Invalid JSON body'
          })
          return
        }
        const parsed = validateMobileRoomCreateInput(rawBody)
        if (!parsed.ok) {
          sendJson(res, 400, { ok: false, code: parsed.code, message: parsed.message })
          return
        }
        const result = await this.createRoom(device.deviceId, parsed.command)
        if (!result.ok) {
          sendJson(res, result.status, { ok: false, code: result.code, message: result.message })
        } else {
          sendJson(res, 201, {
            ok: true,
            roomId: result.roomId,
            ...(result.room ? { room: result.room } : {})
          })
        }
        return
      }

      const roomSendMatch = /^\/api\/mobile\/v1\/rooms\/([^/]+)\/send$/.exec(pathname)
      if (method === 'POST' && roomSendMatch) {
        const roomId = decodeURIComponent(roomSendMatch[1]!)
        const body = await readJsonBody(req)
        if (!this.devices.has(device.deviceId) || !this.server) {
          sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
          return
        }
        const text = typeof body['text'] === 'string' ? body['text'].trim() : ''
        if (!text) {
          sendJson(res, 400, { ok: false, message: 'Message text is required' })
          return
        }
        const id = body['clientMessageId']
        if (id !== undefined && (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
          sendJson(res, 400, { ok: false, message: 'Invalid client message ID' })
          return
        }
        const result = await this.queueSend(
          device.deviceId,
          {
            roomId,
            text,
            clientMessageId: id ?? `mobile_${randomUUID()}`
          },
          this.options.onSendRoomMessage
        )
        if (!result.ok) {
          sendJson(res, result.status, { ok: false, message: result.message })
        } else {
          sendJson(res, 200, { ok: true, messageId: result.messageId, acceptedAt: Date.now() })
        }
        return
      }

      const roomStopMatch = /^\/api\/mobile\/v1\/rooms\/([^/]+)\/stop$/.exec(pathname)
      if (method === 'POST' && roomStopMatch) {
        const roomId = decodeURIComponent(roomStopMatch[1]!)
        if (!this.devices.has(device.deviceId) || !this.server) {
          sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
          return
        }
        this.options.onCommand?.({ kind: 'stopRoom', roomId })
        sendJson(res, 200, { ok: true })
        return
      }

      const newSessionMatch = /^\/api\/mobile\/v1\/bots\/([^/]+)\/new-session$/.exec(pathname)
      if (method === 'POST' && newSessionMatch) {
        const botId = decodeURIComponent(newSessionMatch[1]!)
        this.options.onCommand?.({ kind: 'newSession', botId })
        sendJson(res, 200, { ok: true })
        return
      }

      const retryMatch = /^\/api\/mobile\/v1\/bots\/([^/]+)\/messages\/([^/]+)\/retry$/.exec(pathname)
      if (method === 'POST' && retryMatch) {
        const botId = decodeURIComponent(retryMatch[1]!)
        const messageId = decodeURIComponent(retryMatch[2]!)
        this.options.onCommand?.({ kind: 'retryMessage', botId, messageId })
        sendJson(res, 200, { ok: true })
        return
      }

      const recallMatch = /^\/api\/mobile\/v1\/bots\/([^/]+)\/messages\/([^/]+)\/recall$/.exec(pathname)
      if (method === 'POST' && recallMatch) {
        const botId = decodeURIComponent(recallMatch[1]!)
        const messageId = decodeURIComponent(recallMatch[2]!)
        this.options.onCommand?.({ kind: 'recallMessage', botId, messageId })
        sendJson(res, 200, { ok: true })
        return
      }

      const decisionMatch = /^\/api\/mobile\/v1\/decisions\/([^/]+)\/decide$/.exec(pathname)
      if (method === 'POST' && decisionMatch) {
        const decisionId = decodeURIComponent(decisionMatch[1]!)
        const body = await readJsonBody(req)
        if (!this.devices.has(device.deviceId) || !this.server) {
          sendJson(res, 401, { ok: false, code: 'unavailable', message: '设备未授权或已被电脑端移除' })
          return
        }
        const result = await this.decideDecision(device.deviceId, decisionId, body)
        if (!result.ok) {
          sendJson(res, result.status, { ok: false, code: result.code, message: result.message })
        } else {
          sendJson(res, 200, {
            ok: true,
            decisionId: result.decisionId,
            optionId: result.optionId,
            status: result.status,
            ...(result.alreadyResolved ? { alreadyResolved: true } : {})
          })
        }
        return
      }

      const approvalMatch = /^\/api\/mobile\/v1\/approvals\/([^/]+)\/([^/]+)$/.exec(pathname)
      if (method === 'POST' && approvalMatch) {
        const accountId = decodeURIComponent(approvalMatch[1]!)
        const approvalId = decodeURIComponent(approvalMatch[2]!)
        const body = await readJsonBody(req)
        if (!this.devices.has(device.deviceId) || !this.server) {
          sendJson(res, 401, { ok: false, message: '设备未授权或已被电脑端移除' })
          return
        }
        if (body['optionId'] !== undefined) {
          const account = this.latestSnapshot.accounts[accountId]
          const fallbackId = `approval:${account?.platformId ?? 'meta-muse'}:${accountId}:${approvalId}`
          const matched = (this.latestSnapshot.decisions ?? []).find(
            (d) => d.accountId === accountId && (d.approvalId === approvalId || d.id === approvalId || d.id === fallbackId)
          )
          const result = await this.decideDecision(device.deviceId, matched?.id ?? fallbackId, body, {
            accountId,
            approvalId
          })
          if (!result.ok) {
            sendJson(res, result.status, { ok: false, code: result.code, message: result.message })
          } else {
            sendJson(res, 200, {
              ok: true,
              decisionId: result.decisionId,
              optionId: result.optionId,
              status: result.status,
              ...(result.alreadyResolved ? { alreadyResolved: true } : {})
            })
          }
          return
        }
        const platformId = String(body['platformId'] ?? 'meta-muse') as MobileRelayCommand & {
          kind: 'decideApproval'
        } extends { platformId: infer P }
          ? P
          : never
        const decision = String(body['decision'] ?? 'deny') as
          | 'allow_once'
          | 'allow_session'
          | 'allow_always'
          | 'deny'
          | 'deny_always'
        const scope = typeof body['scope'] === 'string' && body['scope'].trim() ? body['scope'].trim() : undefined
        const rawUrl = typeof body['opensUrl'] === 'string' ? body['opensUrl'].trim() : ''
        const opensUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined
        // #94: first answer wins; a second click (either side) gets it back and runs nothing.
        const label = this.latestSnapshot.approvals[accountId]?.find((a) => a.id === approvalId)?.title
        const { won, record } = this.sessions.claim(approvalKey(accountId, approvalId), decision, 'phone', label)
        if (won) {
          this.options.onCommand?.({
            kind: 'decideApproval',
            accountId,
            platformId,
            approvalId,
            decision,
            ...(scope ? { scope } : {}),
            ...(opensUrl ? { opensUrl } : {})
          })
        }
        sendJson(res, 200, { ok: true, already: !won, record })
        return
      }

      const hubReq = {
        method, pathname, deviceId: device.deviceId,
        search: new URL(req.url || '/', 'http://localhost').searchParams,
        readBody: () => readJsonBody(req)
      }
      const routed = (await this.mcp.handlePhone(hubReq)) ?? (await this.sessions.handle(hubReq))
      if (routed) {
        sendJson(res, routed.status, routed.body)
        return
      }

      sendJson(res, 404, { ok: false, message: 'Not found' })
    } catch (error) {
      if (res.destroyed || res.headersSent) return
      sendJson(res, 500, {
        ok: false,
        message: error instanceof Error ? error.message : String(error)
      })
    }
  }

  private async createRoom(
    deviceId: string,
    command: MobileRoomCreateCommand
  ): Promise<MobileRoomCreateResult> {
    const dispatch = this.options.onCreateRoom
    if (!dispatch) {
      return { ok: false, status: 503, code: 'unavailable', message: 'Desktop is unavailable' }
    }
    const dispatched: MobileRoomCreateCommand = { ...command, deviceId }
    if (!command.clientRequestId) {
      try {
        return await dispatch(dispatched)
      } catch {
        return MOBILE_ROOM_CREATE_UNCONFIRMED
      }
    }

    const now = Date.now()
    for (const [id, entry] of this.roomCreates) {
      if (entry.expiresAt <= now) this.roomCreates.delete(id)
    }
    const key = JSON.stringify([deviceId, command.clientRequestId])
    const fingerprint = sha256Hex(JSON.stringify([
      command.title ?? '',
      command.goal ?? '',
      command.memberIds,
      command.mode ?? 'auto',
      command.turnLimit ?? 8
    ]))
    const previous = this.roomCreates.get(key)
    if (previous) {
      return previous.fingerprint === fingerprint
        ? this.waitForRoomCreateAcknowledgment(previous)
        : { ok: false, status: 409, code: 'duplicate_request', message: 'Request ID is already in use' }
    }
    if (this.roomCreates.size >= MAX_ROOM_CREATE_RECORDS) {
      const oldest = this.roomCreates.keys().next().value
      if (oldest !== undefined) this.roomCreates.delete(oldest)
    }

    const entry: PendingRoomCreate = { fingerprint, waiters: new Set(), expiresAt: Infinity }
    this.roomCreates.set(key, entry)
    void Promise.resolve()
      .then(() => dispatch(dispatched))
      .catch(() => MOBILE_ROOM_CREATE_UNCONFIRMED as MobileRoomCreateResult)
      .then((result) => {
        if (result.ok) {
          entry.result = { ok: true, roomId: result.roomId }
          entry.expiresAt = Date.now() + SEND_RETRY_TTL_MS
        } else {
          this.roomCreates.delete(key)
        }
        for (const waiter of entry.waiters) waiter(result)
      })
    return this.waitForRoomCreateAcknowledgment(entry)
  }

  private waitForRoomCreateAcknowledgment(entry: PendingRoomCreate): Promise<MobileRoomCreateResult> {
    if (entry.result) return Promise.resolve(entry.result)
    return new Promise((resolve) => {
      const finish = (result: MobileRoomCreateResult) => {
        clearTimeout(timer)
        entry.waiters.delete(finish)
        resolve(result)
      }
      const timer = setTimeout(
        () => finish(MOBILE_ROOM_CREATE_UNCONFIRMED), this.options.sendAckTimeoutMs ?? SEND_ACK_TIMEOUT_MS
      )
      entry.waiters.add(finish)
    })
  }

  private async queueSend<T extends MobileSendCommand | MobileRoomSendCommand>(
    deviceId: string,
    command: T,
    dispatch: ((command: T) => Promise<MobileSendResult>) | undefined
  ): Promise<MobileSendResult> {
    const now = Date.now()
    for (const [id, entry] of this.sends) {
      if (entry.expiresAt <= now) this.sends.delete(id)
    }
    const key = JSON.stringify([deviceId, command.clientMessageId])
    const targetId = 'botId' in command ? `bot:${command.botId}` : `room:${command.roomId}`
    const attSig = ('attachments' in command ? command.attachments ?? [] : []).map((a) => [
      a.name,
      a.mimeType,
      sha256Hex(a.dataUrl)
    ])
    const fingerprint = sha256Hex(JSON.stringify([targetId, command.text, attSig]))
    const previous = this.sends.get(key)
    if (previous) {
      return previous.fingerprint === fingerprint
        ? this.waitForSendAcknowledgment(previous)
        : { ok: false, status: 409, message: 'Message ID is already in use' }
    }
    if (!dispatch || this.sends.size >= MAX_SEND_RECORDS) {
      return { ok: false, status: 503, message: 'Desktop is unavailable' }
    }

    const entry: PendingSend = { fingerprint, waiters: new Set(), expiresAt: Infinity }
    this.sends.set(key, entry)
    void Promise.resolve().then(() => dispatch(command)).catch(() => MOBILE_SEND_UNCONFIRMED).then((result) => {
      entry.result = result
      if (result.ok || result === MOBILE_SEND_UNCONFIRMED) entry.expiresAt = Date.now() + SEND_RETRY_TTL_MS
      else this.sends.delete(key)
      for (const waiter of entry.waiters) waiter(result)
    })
    return this.waitForSendAcknowledgment(entry)
  }

  private waitForSendAcknowledgment(entry: PendingSend): Promise<MobileSendResult> {
    if (entry.result) return Promise.resolve(entry.result)
    return new Promise((resolve) => {
      const finish = (result: MobileSendResult) => {
        clearTimeout(timer)
        entry.waiters.delete(finish)
        resolve(result)
      }
      const timer = setTimeout(
        () => finish(MOBILE_SEND_UNCONFIRMED), this.options.sendAckTimeoutMs ?? SEND_ACK_TIMEOUT_MS
      )
      entry.waiters.add(finish)
    })
  }
}

export function defaultMobileSyncDevicesPath(userDataDir: string): string {
  return join(userDataDir, 'mobile-sync-devices.json')
}
