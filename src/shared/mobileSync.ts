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
  pushSnapshotPatch: 'bothub:mobile-sync:push-snapshot-patch',
  pushEvent: 'bothub:mobile-sync:push-event',
  stateChanged: 'bothub:mobile-sync:state-changed',
  command: 'bothub:mobile-sync:command',
  sendCommand: 'bothub:mobile-sync:send-command',
  sendRoomCommand: 'bothub:mobile-sync:send-room-command',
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

export interface MobileSyncedRoomMember {
  botId: string
  name: string
  /** Omitted for platforms that v1 companion clients do not decode (e.g. gemini). */
  platformId?: MobilePlatformId
  role: 'coordinator' | 'member'
  state: 'working' | 'waiting' | 'done' | 'failed' | 'idle'
  detail?: string
}

export interface MobileSyncedRoomMessage {
  id: string
  author: string
  authorBotId?: string
  text: string
  createdAt?: number
  notice?: boolean
  final?: boolean
  handoffBotIds?: string[]
  media?: MuseMediaPartView[]
}

export interface MobileSyncedRoomTask {
  id: string
  assigneeBotId: string
  assigneeName: string
  prompt: string
  assignedBy: string
  state: 'queued' | 'working' | 'done' | 'failed'
  updatedAt?: number
}

export interface MobileSyncedRoomTaskCounts {
  open: number
  working: number
  done: number
  failed: number
  total: number
}

export interface MobileSyncedRoom {
  id: string
  title: string
  pinned?: boolean
  mode: 'manual' | 'auto'
  coordinatorId?: string
  goal: string
  isFinal: boolean
  running: boolean
  speaker?: string
  turn?: number
  turnLimit: number
  error?: string
  taskCounts: MobileSyncedRoomTaskCounts
  members: MobileSyncedRoomMember[]
  tasks: MobileSyncedRoomTask[]
  messages: MobileSyncedRoomMessage[]
  liveReply?: MobileSyncedRoomMessage
  updatedAtMs: number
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
  rooms?: MobileSyncedRoom[]
}

// Optional metadata used only on the existing desktop snapshot IPC channel.
export interface MobileWorkspaceSnapshotUpdate extends MobileWorkspaceSnapshot {
  snapshotRequestId?: string
  publishSnapshot?: boolean
  syncEpoch?: string
  syncRevision?: number
}

export const MOBILE_SYNC_SNAPSHOT_PATCH_CAPABILITY = 'snapshot-patch-v1' as const

export type MobileSyncedRoomPatch =
  | MobileSyncedRoom
  | (Omit<Partial<MobileSyncedRoom>, 'id'> & { id: string })

export interface MobileWorkspaceSnapshotPatch {
  epoch: string
  baseRevision: number
  revision: number
  updatedAtMs: number
  selectedBotId?: string | null
  groups?: MobileSyncedGroup[]
  bots?: MobileSyncedBot[]
  accounts?: Record<string, MobileSyncedAccount>
  approvals?: Record<string, HermesApprovalView[]>
  messages?: {
    upsert: Record<string, MobileSyncedMessage[]>
    remove: string[]
  }
  rooms?: {
    upsert: MobileSyncedRoomPatch[]
    remove: string[]
  }
}

const OPTIONAL_ROOM_KEYS = ['pinned', 'coordinatorId', 'speaker', 'turn', 'error', 'liveReply'] as const
const ROOM_PATCH_KEYS = [
  'title',
  'pinned',
  'mode',
  'coordinatorId',
  'goal',
  'isFinal',
  'running',
  'speaker',
  'turn',
  'turnLimit',
  'error',
  'taskCounts',
  'members',
  'tasks',
  'messages',
  'liveReply',
  'updatedAtMs'
] as const

function diffRoom(prev: MobileSyncedRoom, next: MobileSyncedRoom): MobileSyncedRoomPatch {
  for (const key of OPTIONAL_ROOM_KEYS) {
    if (prev[key] !== undefined && next[key] === undefined) return next
  }
  const patch: Record<string, unknown> = { id: next.id }
  let changed = false
  for (const key of ROOM_PATCH_KEYS) {
    if (!Object.is(prev[key], next[key])) {
      patch[key] = next[key]
      changed = true
    }
  }
  return changed ? (patch as MobileSyncedRoomPatch) : prev
}

/**
 * Computes a dirty-section delta using structural sharing (`===`) between two
 * snapshots built by the desktop bridge. Returns null when nothing changed.
 */
export function diffMobileSnapshots(
  prev: MobileWorkspaceSnapshot,
  next: MobileWorkspaceSnapshot,
  epoch: string,
  baseRevision: number,
  revision: number
): MobileWorkspaceSnapshotPatch | null {
  const patch: MobileWorkspaceSnapshotPatch = {
    epoch,
    baseRevision,
    revision,
    updatedAtMs: next.updatedAtMs
  }
  let changed = false

  if (prev.selectedBotId !== next.selectedBotId) {
    patch.selectedBotId = next.selectedBotId
    changed = true
  }
  if (prev.groups !== next.groups) {
    patch.groups = next.groups
    changed = true
  }
  if (prev.bots !== next.bots) {
    patch.bots = next.bots
    changed = true
  }
  if (prev.accounts !== next.accounts) {
    patch.accounts = next.accounts
    changed = true
  }
  if (prev.approvals !== next.approvals) {
    patch.approvals = next.approvals
    changed = true
  }

  if (prev.messages !== next.messages) {
    const upsert: Record<string, MobileSyncedMessage[]> = {}
    const remove: string[] = []
    let hasUpsert = false
    for (const botId of Object.keys(prev.messages)) {
      if (!Object.hasOwn(next.messages, botId)) remove.push(botId)
    }
    for (const [botId, list] of Object.entries(next.messages)) {
      if (!Object.hasOwn(prev.messages, botId) || prev.messages[botId] !== list) {
        upsert[botId] = list
        hasUpsert = true
      }
    }
    if (hasUpsert || remove.length > 0) {
      patch.messages = { upsert, remove }
      changed = true
    }
  }

  if (prev.rooms !== next.rooms) {
    const prevRooms = prev.rooms ?? []
    const nextRooms = next.rooms ?? []
    const prevById = new Map(prevRooms.map((room) => [room.id, room]))
    const nextIds = new Set(nextRooms.map((room) => room.id))
    const upsert: MobileSyncedRoomPatch[] = []
    const remove: string[] = []
    for (const room of prevRooms) {
      if (!nextIds.has(room.id)) remove.push(room.id)
    }
    for (const room of nextRooms) {
      const before = prevById.get(room.id)
      if (!before) {
        upsert.push(room)
      } else if (before !== room) {
        const delta = diffRoom(before, room)
        if (delta !== before) upsert.push(delta)
      }
    }
    if (upsert.length > 0 || remove.length > 0) {
      patch.rooms = { upsert, remove }
      changed = true
    }
  }

  return changed ? patch : null
}

function isFullSyncedRoom(room: MobileSyncedRoomPatch): room is MobileSyncedRoom {
  return (
    'title' in room && typeof room.title === 'string' &&
    'mode' in room && typeof room.mode === 'string' &&
    'goal' in room && typeof room.goal === 'string' &&
    'isFinal' in room && typeof room.isFinal === 'boolean' &&
    'running' in room && typeof room.running === 'boolean' &&
    'turnLimit' in room && typeof room.turnLimit === 'number' &&
    'taskCounts' in room && Boolean(room.taskCounts) &&
    'members' in room && Array.isArray(room.members) &&
    'tasks' in room && Array.isArray(room.tasks) &&
    'messages' in room && Array.isArray(room.messages) &&
    'updatedAtMs' in room && typeof room.updatedAtMs === 'number'
  )
}

/**
 * Applies a dirty-section delta immutably, retaining references for untouched
 * sections so downstream JSON encoders and UI selectors can skip unchanged data.
 */
export function applyMobileSnapshotPatch(
  base: MobileWorkspaceSnapshot,
  patch: MobileWorkspaceSnapshotPatch
): MobileWorkspaceSnapshot {
  let messages = base.messages
  if (patch.messages) {
    messages = { ...base.messages }
    for (const botId of patch.messages.remove) delete messages[botId]
    for (const [botId, list] of Object.entries(patch.messages.upsert)) messages[botId] = list
  }

  let rooms = base.rooms
  if (patch.rooms) {
    const removed = new Set(patch.rooms.remove)
    const upsertById = new Map(patch.rooms.upsert.map((room) => [room.id, room]))
    const seen = new Set<string>()
    const merged: MobileSyncedRoom[] = []
    for (const room of base.rooms ?? []) {
      if (removed.has(room.id)) continue
      seen.add(room.id)
      const delta = upsertById.get(room.id)
      if (!delta) {
        merged.push(room)
      } else if (isFullSyncedRoom(delta)) {
        merged.push(delta)
      } else {
        merged.push({ ...room, ...delta })
      }
    }
    for (const delta of patch.rooms.upsert) {
      if (!seen.has(delta.id) && !removed.has(delta.id) && isFullSyncedRoom(delta)) merged.push(delta)
    }
    rooms = merged
  }

  return {
    version: 1,
    updatedAtMs: patch.updatedAtMs,
    hostName: base.hostName,
    selectedBotId: patch.selectedBotId !== undefined ? patch.selectedBotId : base.selectedBotId,
    groups: patch.groups ?? base.groups,
    bots: patch.bots ?? base.bots,
    accounts: patch.accounts ?? base.accounts,
    messages,
    approvals: patch.approvals ?? base.approvals,
    ...(rooms !== undefined ? { rooms } : {})
  }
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
      snapshotRevision?: number
    }
  | {
      type: 'snapshot_patch'
      patch: MobileWorkspaceSnapshotPatch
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

export interface MobileRoomSendCommand {
  roomId: string
  text: string
  clientMessageId: string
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
      kind: 'stopRoom'
      roomId: string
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
