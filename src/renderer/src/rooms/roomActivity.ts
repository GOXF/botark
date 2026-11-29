import { desktopCopy } from '@/lib/desktopCopy'
import type { MemberStatus } from './memberStatus'
import type { RoomMember } from './model'

/** Where a member's in-room「需要你」cards sit, so「去处理」can scroll to them. */
export const roomAsksAnchor = (botId: string) => `room-asks-${botId}`

export interface ActivityRow {
  member: RoomMember
  status: MemberStatus
}

/** Non-idle members, those who need you first, then working, failed, just done. */
export function activityRows(members: RoomMember[], statuses: Record<string, MemberStatus | undefined>): ActivityRow[] {
  const order = { wait: 0, run: 1, fail: 2, done: 3, idle: 4 } as const
  return members
    .map((member) => ({ member, status: statuses[member.botId] }))
    .filter((r): r is ActivityRow => !!r.status && r.status.column !== 'idle')
    .sort((a, b) => order[a.status.column] - order[b.status.column])
}

/** 「成员动态 · N 位在忙 · M 位等你」, leaving out the parts that are zero. */
export function activityTitle(rows: ActivityRow[]): string {
  const busy = rows.filter((r) => r.status.column === 'run').length
  const waiting = rows.filter((r) => r.status.column === 'wait').length
  return [
    desktopCopy('成员动态', 'Member activity'),
    busy ? desktopCopy('{0} 位在忙', '{0} busy', [String(busy)]) : '',
    waiting ? desktopCopy('{0} 位等你', '{0} waiting for you', [String(waiting)]) : ''
  ].filter(Boolean).join(' · ')
}
