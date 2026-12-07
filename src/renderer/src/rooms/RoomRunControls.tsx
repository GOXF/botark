import { Pause, Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { desktopCopy } from '@/lib/desktopCopy'
import { pauseRoomByButton, resumeRoomByButton, stopRoom, useRooms } from './roomStore'
import { roomRunStrip } from './roomRunStrip'
import { isHumanRoomMessage } from './model'
import { collabChain, queuedHops } from './collabChain'
import { ChainHops } from './RoomCollabChain'

/**
 * GOXF #75 群聊暂停 / 继续（效果图 v39-room-pause）。
 * 顶部：原来的「停止」拆成「暂停 / 继续」和「停止」（停止仍是整轮中止）。
 */
export function RoomRunButtons({ roomId }: { roomId: string }) {
  const speaker = useRooms((s) => s.speakers[roomId])
  const paused = useRooms((s) => Boolean(s.paused?.[roomId]))
  if (!speaker && !paused) return null
  return (
    <>
      {paused ? (
        <Button size="sm" onClick={() => resumeRoomByButton(roomId)}><Play aria-hidden />{desktopCopy('继续', 'Resume')}</Button>
      ) : (
        <Button size="sm" onClick={() => pauseRoomByButton(roomId)}><Pause aria-hidden />{desktopCopy('暂停', 'Pause')}</Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => stopRoom(roomId)}><Square aria-hidden />{desktopCopy('停止', 'Stop')}</Button>
    </>
  )
}

/** GOXF #75: the line over the input box — who is writing, or that the round is paused, with 「继续」. */
export function RoomRunStatusStrip({ roomId }: { roomId: string }) {
  const speaker = useRooms((s) => s.speakers[roomId])
  const paused = useRooms((s) => s.paused?.[roomId])
  // GOXF #69 + #75: 成员之间自动来回 N / M 次
  const progress = useRooms((s) => s.turnProgress[roomId])
  const strip = roomRunStrip({ speaker, paused, hops: progress ? { count: progress.turn, limit: progress.limit } : undefined })
  // GOXF #103（效果图 v41-room-collab-chain）：进行中且已有两棒以上时，把本轮每一棒排成链。
  const room = useRooms((s) => s.rooms.find((r) => r.id === roomId))
  if (!strip) return null
  if (!paused && speaker && room) {
    const human = room.messages.findLast((m) => isHumanRoomMessage(m) && !m.handoff)
    const live = speaker.split('、').map((n) => n.trim()).filter(Boolean)
    const hops = human ? [...collabChain(room.messages, human.id, live), ...queuedHops(room.messages, human.id, room.members, live)] : []
    if (hops.length >= 2) {
      return (
        <div role="status" title={strip.text} className="mb-1.5 flex h-8 items-center gap-2 rounded-xl bg-hover pr-0.5 pl-3 text-[12px] text-ink-secondary">
          <ChainHops hops={hops} />
          <Button size="sm" onClick={() => pauseRoomByButton(roomId)}><Pause aria-hidden />{desktopCopy('暂停', 'Pause')}</Button>
          <Button size="sm" variant="ghost" onClick={() => stopRoom(roomId)}><Square aria-hidden />{desktopCopy('停止', 'Stop')}</Button>
        </div>
      )
    }
  }
  return (
    <div role="status" className="mb-1.5 flex h-8 items-center gap-2 rounded-xl bg-hover pr-0.5 pl-3 text-[12px] text-ink-secondary">
      <span className="min-w-0 flex-1 truncate">{strip.text}</span>
      {strip.resume && (
        <Button size="sm" variant="primary" onClick={() => resumeRoomByButton(roomId)}><Play aria-hidden />{desktopCopy('继续', 'Resume')}</Button>
      )}
    </div>
  )
}
