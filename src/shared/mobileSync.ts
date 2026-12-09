import type { HermesApprovalView, MuseMediaPartView, MuseToolCallView } from './ipc'
import type { InteractionRecord, MobileSyncedCard, MobileSyncedOption, PhoneViewing } from './mobileSyncSessions'
import type { McpVia, McpView } from './mobileSyncMcp'

export type MobilePlatformId = 'meta-muse' | 'grok' | 'hark' | 'dot' | 'hermes' | 'antigravity' | 'cue' | 'ds-bot' | 'gemini' | 'external'

/** Clients that decode unknown platform ids send this capability (HTTP header / `caps` WS query). */
export const MOBILE_CAPS_HEADER = 'x-botark-caps'
export const MOBILE_CAP_OPEN_PLATFORMS = 'open-platforms'
/** Older companions (and iOS) decode platform ids as closed enums; they never see these. */
const LEGACY_HIDDEN_PLATFORMS: ReadonlySet<MobilePlatformId> = new Set(['gemini', 'external'])

export function hasMobileCap(raw: string | string[] | null | undefined, cap: string): boolean {
  const list = Array.isArray(raw) ? raw.join(',') : raw ?? ''
  return list.split(',').some((c) => c.trim() === cap)
}

export function legacyMobileSnapshot(snapshot: MobileWorkspaceSnapshot): MobileWorkspaceSnapshot {
  const hidden = new Set(snapshot.bots.filter((b) => LEGACY_HIDDEN_PLATFORMS.has(b.platformId)).map((b) => b.id))
  const accounts = Object.fromEntries(
    Object.entries(snapshot.accounts).filter(([, a]) => !LEGACY_HIDDEN_PLATFORMS.has(a.platformId))
  )
  if (hidden.size === 0 && Object.keys(accounts).length === Object.keys(snapshot.accounts).length) return snapshot
  return {
    ...snapshot,
    selectedBotId: snapshot.selectedBotId && hidden.has(snapshot.selectedBotId) ? null : snapshot.selectedBotId,
    bots: snapshot.bots.filter((b) => !hidden.has(b.id)),
    accounts,
    messages: Object.fromEntries(Object.entries(snapshot.messages).filter(([id]) => !hidden.has(id)))
  }
}
export type MobileConnectionStatus = 'online' | 'busy' | 'attention' | 'offline' | 'error'

export const MOBILE_SYNC_CHANNELS = {
  getState: 'bothub:mobile-sync:get-state',
  start: 'bothub:mobile-sync:start',
  stop: 'bothub:mobile-sync:stop',
  rotatePairing: 'bothub:mobile-sync:rotate-pairing',
  setIncludeDirectCredentials: 'bothub:mobile-sync:set-include-direct-credentials',
  setRelayToken: 'bothub:mobile-sync:set-relay-token',
  revokeDevice: 'bothub:mobile-sync:revoke-device',
  exportOfflineBundle: 'bothub:mobile-sync:export-offline-bundle',
  pushSnapshot: 'bothub:mobile-sync:push-snapshot',
  pushEvent: 'bothub:mobile-sync:push-event',
  stateChanged: 'bothub:mobile-sync:state-changed',
  command: 'bothub:mobile-sync:command',
  sendCommand: 'bothub:mobile-sync:send-command',
  sendCommandResult: 'bothub:mobile-sync:send-command-result',
  /** #94: main asks the renderer for a session list / one session's history. */
  query: 'bothub:mobile-sync:query',
  queryResult: 'bothub:mobile-sync:query-result',
  /** #94: the desktop claims an option / approval before running it (first click wins). */
  claim: 'bothub:mobile-sync:claim',
  /** #96 MCP 控制 (desktop side: any change; phones are checked in the server). */
  mcpUpdate: 'bothub:mobile-sync:mcp-update',
  mcpRotate: 'bothub:mobile-sync:mcp-rotate',
  mcpCopyToken: 'bothub:mobile-sync:mcp-copy-token',
  mcpDisconnect: 'bothub:mobile-sync:mcp-disconnect',
  mcpDecide: 'bothub:mobile-sync:mcp-decide'
} as const

export interface MobileSyncedAccount {
  id: string
  platformId: MobilePlatformId
  displayName: string
  handle: string
  status: MobileConnectionStatus
  statusDetail?: string
}

export interface MobileSyncedGroup {
  id: string
  name: string
  collapsed: boolean
}

export interface MobileSyncedBot {
  id: string
  platformId: MobilePlatformId
  name: string
  avatar?: string
  avatarShape?: string
  avatarColor?: string
  emoji?: string
  groupId: string
  pinned?: boolean
  activeAccountId: string
  activeSessionId?: string
  lastActivityAt: number
}

export interface MobileSyncedMessage {
  id: string
  botId: string
  accountId: string
  role: 'user' | 'bot'
  text: string
  createdAt: number
  delivery?: 'sending' | 'accepted' | 'sent' | 'failed' | 'no-reply'
  error?: string
  tools?: MuseToolCallView[]
  media?: MuseMediaPartView[]
  /** GOXF #92: the message this one quotes (desktop Composer's replyingTo). */
  replyToId?: string
  replyQuote?: string
  /** GOXF #92: recalled with 撤回; phones show 「你撤回了一条消息」 instead of the bubble. */
  recalled?: true
  /** GOXF #94 (cap sessions-widgets only): option buttons and read-only progress cards. */
  options?: MobileSyncedOption[]
  cards?: MobileSyncedCard[]
  /** GOXF #96: sent by an external AI over MCP (older clients ignore it). */
  via?: McpVia
}

export interface MobileWorkspaceSnapshot {
  version: 1
  updatedAtMs: number
  hostName: string
  selectedBotId: string | null
  groups: MobileSyncedGroup[]
  bots: MobileSyncedBot[]
  accounts: Record<string, MobileSyncedAccount>
  messages: Record<string, MobileSyncedMessage[]>
  approvals: Record<string, HermesApprovalView[]>
  /** GOXF #94 (cap sessions-widgets only): first answers by optionKey / approvalKey. */
  interactions?: Record<string, InteractionRecord>
  /** GOXF #94: what this desktop supports, e.g. ['sessions-widgets']. */
  caps?: string[]
}

// Optional metadata used only on the existing desktop snapshot IPC channel.
export interface MobileWorkspaceSnapshotUpdate extends MobileWorkspaceSnapshot {
  snapshotRequestId?: string
  publishSnapshot?: boolean
}

export interface DirectHermesCredential {
  accountId: string
  botId?: string
  botName?: string
  baseUrl: string
  apiKey?: string
  model?: string
  displayName?: string
}

export interface PairedMobileDeviceView {
  deviceId: string
  deviceName: string
  deviceModel?: string
  pairedAtMs: number
  lastSeenAtMs: number
  connected: boolean
}

/** How a desktop address is reached: same Wi-Fi/LAN, Tailscale (100.64.0.0/10), the server relay (`wss://…`), or anything else. */
export type MobileHostKind = 'wifi' | 'tailscale' | 'relay' | 'other'

/** #95 方案 B: frpc tunnel from this desktop to the relay server. */
export type MobileRelayState = 'off' | 'no-token' | 'preparing' | 'connecting' | 'connected' | 'failed'

export interface MobileRelayStatusView {
  state: MobileRelayState
  /** Public address phones use, e.g. `wss://relay.example.com`. */
  url: string
  hasToken: boolean
  /** Short, fixed Chinese reason (never a raw log line). */
  detail?: string
}

export interface MobileHostEntry {
  host: string
  kind: MobileHostKind
}

export interface MobileSyncStateView {
  running: boolean
  port: number | null
  hosts: string[]
  /** Same order as `hosts`, each with its kind. */
  hostEntries: MobileHostEntry[]
  primaryHost: string | null
  hostName: string
  fingerprint: string
  pairUri: string | null
  pairExpiresAtMs: number | null
  includeDirectCredentials: boolean
  devices: PairedMobileDeviceView[]
  /** #95 方案 B relay tunnel status (absent in tests / older builds). */
  relay?: MobileRelayStatusView
  /** GOXF #94: sessions phones are looking at (desktop does not follow), and first answers. */
  phoneViewing?: PhoneViewing[]
  interactions?: Record<string, InteractionRecord>
  /** GOXF #96 MCP 控制 (absent on older builds). */
  mcp?: McpView
  snapshotRequestId?: string
  error?: string
}

export type MobileBridgeLiveEvent =
  | {
      type: 'snapshot'
      snapshot: MobileWorkspaceSnapshot
    }
  | {
      /** Desktop addresses changed (e.g. Tailscale installed); paired phones store them as candidates. Older clients ignore unknown types. */
      type: 'hosts'
      hosts: string[]
      entries: MobileHostEntry[]
      port: number | null
    }
  | {
      type: 'message_delta'
      botId: string
      accountId: string
      messageId: string
      text: string
      tools?: MuseToolCallView[]
      media?: MuseMediaPartView[]
    }
  | {
      type: 'message'
      botId: string
      message: MobileSyncedMessage
    }
  | {
      type: 'typing'
      botId: string
      isTyping: boolean
    }
  | {
      type: 'status'
      accountId: string
      status: MobileConnectionStatus
      detail?: string
    }
  | {
      type: 'approvals'
      accountId: string
      pending: HermesApprovalView[]
    }
  | {
      /** GOXF #94 (cap sessions-widgets only): an option / approval got its first answer. */
      type: 'interaction'
      key: string
      record: InteractionRecord
    }
  | {
      /** GOXF #96 (cap mcp-control only): MCP state, incl. sends waiting for 允许. */
      type: 'mcp'
      mcp: McpView
    }

export interface MobileOutboundAttachment {
  name: string
  mimeType: string
  dataUrl: string
  size?: number
}

export interface MobileSendCommand {
  botId: string
  text: string
  clientMessageId: string
  attachments?: MobileOutboundAttachment[]
  /** GOXF #92: quote reply. Optional: older phones leave both out and send as before. */
  replyToId?: string
  replyQuote?: string
  /** GOXF #96: set when an external AI sent it over MCP. */
  via?: McpVia
}

export type MobileSendResult =
  | { ok: true; messageId: string }
  | { ok: false; status: 400 | 404 | 409 | 503; message: string }

export type MobileRelayCommand =
  | {
      kind: 'stopGeneration'
      botId: string
    }
  | {
      kind: 'newSession'
      botId: string
    }
  | {
      /** 再发一次: a failed/unanswered message retries in place, any other is sent again (a bot reply re-sends the ask it answered). */
      kind: 'retryMessage'
      botId: string
      messageId: string
    }
  | {
      /** GOXF #92 撤回: same path as the desktop's goxfRecall. */
      kind: 'recallMessage'
      botId: string
      messageId: string
    }
  | {
      /** GOXF #94: the phone won the claim on an option button; run it like a desktop click. */
      kind: 'pickOption'
      botId: string
      messageId: string
      widgetId: string
      text: string
      index: number
    }
  | {
      kind: 'decideApproval'
      accountId: string
      platformId: MobilePlatformId
      approvalId: string
      decision: 'allow_once' | 'allow_session' | 'allow_always' | 'deny' | 'deny_always'
    }

export interface PairingUriParts {
  version: number
  hosts: string[]
  port: number
  token: string
  key: string
  name: string
  fp: string
}

export function buildPairingUri(parts: PairingUriParts): string {
  const params = new URLSearchParams({
    v: String(parts.version),
    hosts: parts.hosts.join(','),
    port: String(parts.port),
    token: parts.token,
    key: parts.key,
    name: parts.name,
    fp: parts.fp
  })
  return `botark://pair?${params.toString()}`
}

export function parsePairingUri(raw: string): PairingUriParts | null {
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== 'botark:' || u.host !== 'pair') return null
    const v = Number.parseInt(u.searchParams.get('v') || '1', 10)
    const hosts = (u.searchParams.get('hosts') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const port = Number.parseInt(u.searchParams.get('port') || '0', 10)
    const token = (u.searchParams.get('token') || '').trim()
    const key = (u.searchParams.get('key') || '').trim()
    const name = (u.searchParams.get('name') || 'BotArk Desktop').trim()
    const fp = (u.searchParams.get('fp') || '').trim()
    if (!hosts.length || !Number.isFinite(port) || port <= 0 || port > 65535 || !token || !key) {
      return null
    }
    return { version: v, hosts, port, token, key, name, fp }
  } catch {
    return null
  }
}
