import type { ConnectionStatus, PlatformId } from '@adapters/types'
import type { BotAccount } from '@/types'
import type { RoomMember } from './model'

const CONNECTED: ConnectionStatus[] = ['online', 'busy', 'attention']

/** GOXF: members whose account is signed out, offline or in error (a removed account counts too). */
export function offlineMembers(
  members: ReadonlyArray<RoomMember>,
  accounts: Readonly<Record<string, Pick<BotAccount, 'status'> | undefined>>
): RoomMember[] {
  return members.filter((m) => !CONNECTED.includes(accounts[m.accountId]?.status ?? 'offline'))
}

export type LoginKind = 'browser' | 'settings' | 'connect'

/** Same sign-in a one-to-one chat offers for this platform (Composer's ConnectionNotice). */
export function loginKind(platform: PlatformId): LoginKind {
  if (platform === 'gemini') return 'settings'
  if (platform === 'meta-muse' || platform === 'grok' || platform === 'hark' || platform === 'dot' ||
    platform === 'antigravity' || platform === 'cue') return 'browser'
  return 'connect'
}

