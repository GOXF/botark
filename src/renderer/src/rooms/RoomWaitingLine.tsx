import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useRooms } from './roomStore'

/** 「1 分 20 秒」 — shown once a wait passes 10 seconds. */
export function waitedText(ms: number): string {
  const s = Math.floor(ms / 1000)
  if (s < 10) return ''
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`
}

/** GOXF: under the latest message while a member works on it — who we wait for, and for how long. */
export function RoomWaitingLine({ roomId }: { roomId: string }) {
  useDesktopLocale()
  const speaker = useRooms((s) => s.speakers[roomId])
  const [since, setSince] = useState(() => Date.now())
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setSince(Date.now())
    setNow(Date.now())
  }, [speaker])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const waited = waitedText(now - since)
  return (
    <span data-testid="room-waiting" className="inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">
      <Loader2 className="size-3 animate-spin" aria-hidden />
      {speaker
        ? desktopCopy("等待 @{0} 回复…", "Waiting for @{0}…", [speaker])
        : desktopCopy("已发出 · 回复中", "Delivered · replying")}
      {waited && <span className="tabular-nums text-ink-faint">{waited}</span>}
    </span>
  )
}
