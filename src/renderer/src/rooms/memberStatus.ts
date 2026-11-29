import { useShallow } from 'zustand/react/shallow'
import type { BoardColumn } from '@/lib/boardStatus'
import { useHarkWork } from '@/services/harkWork'
import { useHarkAskCounts } from '@/services/workspaceSync'
import { useBotStore } from '@/store/botStore'
import { snapshotMembers } from './adminContext'
import type { RoomMember } from './model'
import { useRoomLive } from './roomLive'

/** GOXF: one member's state in a group chat — the 任务 board's column plus what it is doing. */
export interface MemberStatus {
  column: BoardColumn
  /** Shown under the name; none = keep the platform · account line. */
  line?: string
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export function memberStatus(input: {
  column: BoardColumn
  speaking: boolean
  roomLine?: string
  activity?: string
  working?: string[]
  last?: string
}): MemberStatus {
  const activity = input.activity?.trim()
  if (input.speaking) return { column: 'run', line: input.roomLine || activity || '正在回复…' }
  switch (input.column) {
    case 'run':
      return { column: 'run', line: activity || (input.working?.length ? `正在做：${input.working.join('、')}` : '工作中…') }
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

/** Live statuses by bot id; re-renders when any signal behind them changes. */
export function useMemberStatuses(roomId: string, members: RoomMember[], speaker?: string): Record<string, MemberStatus> {
  // Subscribe to every store snapshotMembers reads, so the list follows them.
  useBotStore(useShallow((s) => [s.activity, s.typing, s.accounts, s.messages, s.bots]))
  useHarkWork((s) => s.projects)
  useHarkAskCounts((s) => s)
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
      working: snap.working,
      last: snap.last
    })]
  }))
}
