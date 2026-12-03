import { useShallow } from 'zustand/react/shallow'
import { useBotStore } from '@/store/botStore'
import type { MuseToolCall } from '@adapters/types'
import type { RoomMember } from './model'
import { RoomLiveBubble } from './RoomLiveBubble'
import { useRoomLive } from './roomLive'

/** 本轮正在说话的成员（并行时 speakers 是「A、B」）。 */
export function speakingMembers(members: RoomMember[], speaker?: string): RoomMember[] {
  if (!speaker) return []
  const names = new Set(speaker.split('、'))
  return members.filter((m) => names.has(m.name))
}

/**
 * GOXF v32：并行时每个成员各一个实时气泡；只有一人在说时退回原来的单个气泡。
 * 已发完的成员（实时状态已清）不再显示。
 */
export function RoomTurnLive(props: {
  roomId: string
  members: RoomMember[]
  speaker: string
  tools?: MuseToolCall[]
  onStop: () => void
}) {
  const { roomId, members, speaker, tools, onStop } = props
  const speaking = speakingMembers(members, speaker)
  const live = useRoomLive(useShallow((s) => s.members[roomId] ?? {}))
  const bots = useBotStore((s) => s.bots)
  if (speaking.length <= 1) {
    const member = speaking[0]
    return <RoomLiveBubble roomId={roomId} speaker={speaker} member={member}
      bot={member ? bots.find((b) => b.id === member.botId) : undefined} tools={tools} onStop={onStop} />
  }
  const active = speaking.filter((m) => live[m.botId])
  return active.map((m, i) => (
    <RoomLiveBubble key={m.botId} roomId={roomId} speaker={m.name} member={m}
      bot={bots.find((b) => b.id === m.botId)} live={live[m.botId]}
      onStop={i === active.length - 1 ? onStop : undefined} />
  ))
}
