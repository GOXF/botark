import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { Button } from '@/components/ui/Button'
import { NumberStepper } from '@/components/ui/Controls'
import { continueRoundCap, useRooms } from './roomStore'
import { roundCapLive, roundCapRaise, roundCapText, roundStripText, type RoomRoundCap } from './roundCap'

/**
 * GOXF #69 (v39-room-cap): under the message where members' auto chat hit the limit.
 * 「继续」 resumes from whoever is waiting with the same limit; 「调高并继续」 raises the room's limit first.
 * Once the room moves on (new message, new round) the buttons fold into one line.
 */
export function RoomRoundCapCard({ roomId, afterId }: { roomId: string; afterId: string }) {
  const cap = useRooms((s) => s.roundCaps?.[roomId])
  if (!cap || cap.afterId !== afterId) return null
  return <RoundCapCard roomId={roomId} cap={cap} />
}

function RoundCapCard({ roomId, cap }: { roomId: string; cap: RoomRoundCap }) {
  useDesktopLocale()
  const live = useRooms((s) => roundCapLive(cap, s.rooms.find((r) => r.id === roomId)?.messages ?? [], Boolean(s.speakers[roomId])))
  const raise = roundCapRaise(cap.limit, cap.kind)
  const [limit, setLimit] = useState(raise?.initial ?? cap.limit)
  return (
    <div role="status" className="mx-auto w-full max-w-[780px] animate-veil-in">
      <div className="flex max-w-[520px] flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3 shadow-soft">
        <div className="flex items-start gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-attention" aria-hidden />
          <div className="min-w-0 flex-1 text-[13px] text-ink">
            {roundCapText(cap)}
            {cap.waiting.length > 0 && (
              <div className="mt-0.5 text-[12px] text-ink-muted">
                {desktopCopy('待回复：{0}', 'Waiting to reply: {0}', [cap.waiting.map((n) => '@' + n).join('、')])}
              </div>
            )}
          </div>
        </div>
        {live ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={() => void continueRoundCap(roomId, cap.id)}>
              {cap.kind ? desktopCopy('放行这一次', 'Allow once') : desktopCopy('继续', 'Continue')}
            </Button>
            {raise && (
              <div className="flex items-center gap-1.5">
                <NumberStepper value={limit} onChange={setLimit} min={raise.min} max={raise.max}
                  suffix={cap.kind === 'daily' ? desktopCopy('条', '') : cap.kind === 'minutes' ? desktopCopy('分钟', ' min') : desktopCopy('次', '')} aria-label={desktopCopy('新上限', 'New limit')} />
                <Button size="sm" onClick={() => void continueRoundCap(roomId, cap.id, limit)}>
                  {desktopCopy('调高并继续', 'Raise and continue')}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[12px] text-ink-muted">
            {desktopCopy('群里已经有新消息，这张卡片失效了。', 'The room has moved on; this card no longer works.')}
          </p>
        )}
      </div>
    </div>
  )
}

/** GOXF #69 (v39-room-pause, column 1): 「成员之间自动来回 N / M 次」 over the composer, only while a round counts. */
export function RoomRoundStrip({ roomId, speaker }: { roomId: string; speaker?: string }) {
  useDesktopLocale()
  const progress = useRooms((s) => s.turnProgress[roomId])
  const text = roundStripText(progress, speaker)
  if (!text) return null
  return (
    <div role="status" className="mb-1.5 flex h-8 items-center gap-2 rounded-xl bg-hover px-3 text-[12px] text-ink-secondary">
      <span className="min-w-0 flex-1 truncate">{text}</span>
    </div>
  )
}
