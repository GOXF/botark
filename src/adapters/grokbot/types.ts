/** Grok Bot (sand 0.79.3 / api2.cursor.sh) adapter types. */

export type GrokAccountSlot = string // e.g. "grok|user_<ULID>"

export interface GrokAgentSummary {
  id: string
  name: string
  description?: string
  harness?: string
  visibility?: string
  avatarShape?: string
  avatarColor?: string
  /** Optional avatar image URL (proto field `avatar_url`); parsed but not yet consumed by the renderer. */
  avatarUrl?: string
  /** Optional avatar cache-busting version (proto field `avatar_version`); parsed but not yet consumed by the renderer. */
  avatarVersion?: string
  voiceId?: string
  isGroup?: boolean
  unreadCount?: number
  lastMessageId?: string
  awaitingUserResponse?: boolean
}

/** Auto-review resolution enums from 0.79.3 `proto.cjs` (`GrokBotAutoReviewResolution`). */
export type GrokAutoReviewResolution = 'UNSPECIFIED' | 'APPROVED' | 'DENIED' | 'ALWAYS'

export const GROK_AUTO_REVIEW_RESOLUTION: Record<GrokAutoReviewResolution, number> = {
  UNSPECIFIED: 0,
  APPROVED: 1,
  DENIED: 2,
  ALWAYS: 3
}

/** Local tool permission card enums from 0.79.3 `proto.cjs` (`GrokBotLocalToolPermissionResolution`). */
export type GrokLocalToolResolution = 'UNSPECIFIED' | 'ALLOW_ONCE' | 'DENY' | 'ALWAYS' | 'NEVER'

export const GROK_LOCAL_TOOL_RESOLUTION: Record<GrokLocalToolResolution, number> = {
  UNSPECIFIED: 0,
  ALLOW_ONCE: 1,
  DENY: 2,
  ALWAYS: 3,
  NEVER: 4
}

/** Connector grant resolution enums from 0.79.3 `proto.cjs` (`GrokBotConnectorGrantResolution`). */
export type GrokConnectorGrantResolution =
  | 'UNSPECIFIED'
  | 'ALLOWED'
  | 'SKIPPED'
  | 'ALWAYS_THIS_BOT'
  | 'ALWAYS_ALL_TEAM_BOTS'

export const GROK_CONNECTOR_GRANT_RESOLUTION: Record<GrokConnectorGrantResolution, number> = {
  UNSPECIFIED: 0,
  ALLOWED: 1,
  SKIPPED: 2,
  ALWAYS_THIS_BOT: 3,
  ALWAYS_ALL_TEAM_BOTS: 4
}

export interface GrokAuthSession {
  accountId: string
  signedIn?: boolean
  /** Optional legacy in-memory token; Electron main holds the real token via safeStorage. */
  accessToken?: string
  /** Optional Cursor team id header. */
  teamId?: string
  /** Stable machine id used for x-cursor-checksum. */
  machineId?: string
  accountSlot?: GrokAccountSlot
}
