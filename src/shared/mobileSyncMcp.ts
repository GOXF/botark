/**
 * GOXF #96 MCP 控制: an external AI (Claude, Hark… on the phone) drives this desktop over MCP.
 * Everything here is optional on the wire: phones without MOBILE_CAP_MCP never get `mcp` events,
 * and old desktops simply lack the cap in `snapshot.caps`, which phones read as 「电脑端还不支持」.
 */

export const MOBILE_CAP_MCP = 'mcp-control'
/** Path on the mobile-sync port (and through the #95 relay). */
export const MCP_PATH = '/mcp'
/** 「每条先问我」: an unanswered confirmation is denied after this long. */
export const MCP_CONFIRM_TTL_MS = 2 * 60_000
/** 「这个会话 30 分钟内不再问」. */
export const MCP_QUIET_MS = 30 * 60_000
export const MCP_LOG_MAX = 50

export type McpAccess = 'read' | 'send'
export type McpApprovedBy = 'phone' | 'desktop' | 'auto'
export type McpDecider = 'phone' | 'desktop' | 'timeout'

export interface McpSettings {
  enabled: boolean
  access: McpAccess
  /** Only meaningful with access 'send'. */
  askEach: boolean
}

export const MCP_DEFAULT_SETTINGS: McpSettings = { enabled: false, access: 'read', askEach: true }

/** 「经 Claude（MCP）· 你在手机上允许 · 12:21」 under a message the AI sent. */
export interface McpVia {
  client: string
  approvedBy: McpApprovedBy
  at: number
}

export type McpActionKind = 'send' | 'retry' | 'recall'

/** A send waiting for 允许 / 拒绝 on the phone or the desktop (first answer wins). */
export interface McpPendingConfirm {
  id: string
  client: string
  kind: McpActionKind
  botId: string
  botName: string
  sessionTitle?: string
  text: string
  createdAt: number
  expiresAt: number
}

export interface McpDecisionRecord {
  allow: boolean
  by: McpDecider
  at: number
  quiet: boolean
}

export interface McpLogEntry {
  at: number
  client: string
  text: string
  /** Short result chip: 已允许 / 已拒绝 / 无需确认 / 发送失败 / 口令被拒. */
  tag?: string
  tone?: 'ok' | 'err'
}

export interface McpClientView {
  id: string
  name: string
  lastSeenAt: number
}

/** What both the desktop card and the phone screen render. The token itself is never in it. */
export interface McpView {
  settings: McpSettings
  /** Last 4 characters, for 「••••••••••••  k7Q2」. */
  tokenTail: string
  /** False when the OS keychain (safeStorage) is unavailable: the token lives only until restart. */
  tokenPersisted: boolean
  /** Paths phones / desktops copy, e.g. http://192.168.1.8:19472/mcp. */
  addresses: { kind: 'wifi' | 'tailscale' | 'relay' | 'other'; url: string }[]
  relayOk: boolean
  clients: McpClientView[]
  log: McpLogEntry[]
  pending: McpPendingConfirm[]
  /** Connections refused because they used a replaced token. */
  staleToken?: { count: number; lastAt: number }
  /** Last failed send, for the 「发送失败」 banner. */
  lastFailure?: { client: string; botName: string; reason: string; at: number }
}

export type McpSettingsPatch = Partial<McpSettings>

/**
 * Phone rule (用户 2026-12-07): a phone may only turn MCP off or lower it. Turning it on, raising to
 * 可发消息 and switching 每条先问我 off happen on the desktop only. Returns the refusal, or null.
 */
export function phoneMayApply(current: McpSettings, patch: McpSettingsPatch): string | null {
  if (patch.enabled === true && !current.enabled) return '开启 MCP 要在电脑上做'
  if (patch.access === 'send' && current.access !== 'send') return '升到「可发消息」要在电脑上做'
  if (patch.askEach === false && current.askEach) return '关闭「每条先问我」要在电脑上做'
  return null
}

/** Applies a patch; switching read → send turns 每条先问我 on unless the patch says otherwise. */
export function applyMcpPatch(current: McpSettings, patch: McpSettingsPatch): McpSettings {
  const next: McpSettings = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : current.enabled,
    access: patch.access === 'read' || patch.access === 'send' ? patch.access : current.access,
    askEach: typeof patch.askEach === 'boolean' ? patch.askEach : current.askEach
  }
  if (current.access === 'read' && next.access === 'send' && typeof patch.askEach !== 'boolean') next.askEach = true
  return next
}

export function readMcpPatch(body: Record<string, unknown>): McpSettingsPatch {
  const patch: McpSettingsPatch = {}
  if (typeof body['enabled'] === 'boolean') patch.enabled = body['enabled']
  if (body['access'] === 'read' || body['access'] === 'send') patch.access = body['access']
  if (typeof body['askEach'] === 'boolean') patch.askEach = body['askEach']
  return patch
}

const APPROVED_LABEL: Record<McpApprovedBy, [string, string]> = {
  phone: ['你在手机上允许', 'Allowed on phone'],
  desktop: ['你在电脑上允许', 'Allowed on desktop'],
  auto: ['无需确认', 'No confirmation']
}

export function mcpApprovedLabel(by: McpApprovedBy, en = false): string {
  return APPROVED_LABEL[by][en ? 1 : 0]
}

export function mcpViaTag(client: string, en = false): string {
  return en ? `via ${client} (MCP)` : `经 ${client}（MCP）`
}
