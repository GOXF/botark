import { useShallow } from 'zustand/react/shallow'
import type { BoardColumn } from '@/lib/boardStatus'
import { useHarkWork } from '@/services/harkWork'
import { useConversationTitles, useHarkAskCounts } from '@/services/workspaceSync'
import { useBotStore } from '@/store/botStore'
import { snapshotMembers } from './adminContext'
import { memberHarkTargets, pickMemberLive, useHarkMemberLive, type HarkLiveEntry } from './harkMemberLive'
import type { RoomMember } from './model'
import { useRoomLive } from './roomLive'

/** GOXF: one member's state in a group chat — the 任务 board's column plus what it is doing. */
export interface MemberStatus {
  column: BoardColumn
  /** Shown under the name; none = keep the platform · account line. */
  line?: string
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** What a member is working on when nothing live says so: titles only, never project ids. */
export function workingLine(titles: readonly string[] | undefined, count: number): string {
  if (titles?.length) return `正在做：${titles.join('、')}`
  if (count > 0) return `工作中 · ${count} 个项目`
  return '工作中…'
}

export function memberStatus(input: {
  column: BoardColumn
  speaking: boolean
  roomLine?: string
  activity?: string
  /** Hark's own live line for the member's watched projects (needs-you first). */
  hark?: HarkLiveEntry
  /** Titled working projects; `workingCount` counts untitled ones too. */
  workingTitles?: string[]
  workingCount?: number
  last?: string
}): MemberStatus {
  const activity = input.activity?.trim()
  const harkLine = input.hark?.text.trim()
  if (input.speaking) return { column: 'run', line: input.roomLine || harkLine || activity || '正在回复…' }
  // A live「需要你」from Hark beats whatever the board guessed.
  if (input.hark?.waiting && harkLine) return { column: 'wait', line: harkLine }
  const column = harkLine && (input.column === 'idle' || input.column === 'done') ? 'run' : input.column
  switch (column) {
    case 'run':
      return { column: 'run', line: harkLine || activity || workingLine(input.workingTitles, input.workingCount ?? 0) }
    case 'wait':
      return { column: 'wait', line: activity || '需要你处理' }
    case 'fail':
      return { column: 'fail', line: '上一条没送达' }
    case 'done':
      return { column: 'done', line: input.last ? `刚完成：${clip(input.last.replace(/^user: /, ''), 40)}` : '刚完成' }
    default:
      return { column: 'idle' }
  }
}

/** The Hark projects the room watches, by bot id (empty for other platforms). */
export function useRoomHarkTargets(members: RoomMember[]): Record<string, string[]> {
  const asks = useHarkAskCounts((s) => s)
  const work = useHarkWork((s) => s.projects)
  return Object.fromEntries(members.map((m) => [m.botId, m.platform === 'hark' && m.accountId
    ? memberHarkTargets({ sessionId: m.sessionId, asks: asks[m.accountId], working: work[m.accountId] })
    : []]))
}

/** Live statuses by bot id; re-renders when any signal behind them changes. */
export function useMemberStatuses(roomId: string, members: RoomMember[], speaker?: string): Record<string, MemberStatus> {
  // Subscribe to every store snapshotMembers reads, so the list follows them.
  useBotStore(useShallow((s) => [s.activity, s.typing, s.accounts, s.messages, s.bots]))
  useConversationTitles((s) => s)
  const targets = useRoomHarkTargets(members)
  const live = useHarkMemberLive((s) => s)
  const roomLine = useRoomLive((s) => s.live[roomId]?.line)
  const { bots, activity } = useBotStore.getState()
  const snaps = snapshotMembers(members)
  return Object.fromEntries(members.map((m, i) => {
    const snap = snaps[i]!
    const bot = bots.find((b) => b.id === m.botId)
    const act = bot ? activity[bot.activeAccountId] : undefined
    return [m.botId, memberStatus({
      column: snap.column,
      speaking: speaker === m.name,
      roomLine,
      activity: act?.busy ? (act.text ?? undefined) : undefined,
      hark: pickMemberLive(live, m.accountId, targets[m.botId] ?? []),
      workingTitles: snap.workingTitles,
      workingCount: snap.working?.length ?? 0,
      last: snap.last
    })]
  }))
}
