import { useBotStore } from '@/store/botStore'
import { harkLiveKey, useHarkMemberLive } from './harkMemberLive'
import { memberStreamKey, useRoomMemberStreams } from './harkProjectReplies'
import type { RoomMember } from './model'
import { RoomLiveBubble } from './RoomLiveBubble'

/**
 * GOXF: one「正在写」bubble per member writing in this room's session outside the
 * turn (the turn's speaker has its own bubble), so several show side by side.
 */
export function RoomMemberStreams({ roomId, members, speaker }: { roomId: string; members: RoomMember[]; speaker?: string }) {
  const streams = useRoomMemberStreams()
  const lines = useHarkMemberLive()
  const bots = useBotStore((s) => s.bots)
  return members.map((m) => {
    const text = streams[memberStreamKey(roomId, m.botId)]
    if (!text || m.name === speaker) return null
    const line = m.sessionId ? lines[harkLiveKey(m.accountId, m.sessionId)]?.text : undefined
    return (
      <RoomLiveBubble key={m.botId} roomId={roomId} speaker={m.name} member={m}
        bot={bots.find((b) => b.id === m.botId)} live={{ text, line }} />
    )
  })
}
