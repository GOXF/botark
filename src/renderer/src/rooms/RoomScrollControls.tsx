import { ArrowDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { formatDayLabel } from '@/lib/format'
import { ROOM_WINDOW } from './roomReading'

/** GOXF 阅读体验: "加载更早的消息" at the top of a windowed group transcript. */
export function RoomLoadEarlier({ hidden, onLoad }: { hidden: number; onLoad: () => void }) {
  useDesktopLocale()
  if (hidden <= 0) return null
  const n = String(Math.min(hidden, ROOM_WINDOW))
  return (
    <div className="flex justify-center [overflow-anchor:none]">
      <button
        type="button"
        onClick={onLoad}
        title={desktopCopy('还有 {0} 条更早的消息', '{0} earlier messages', [String(hidden)])}
        className="press inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] font-medium text-ink-secondary hover:bg-hover hover:text-ink"
      >
        <ChevronUp className="size-3.5" aria-hidden />
        {desktopCopy('加载更早的 {0} 条消息', 'Load {0} earlier messages', [n])}
      </button>
    </div>
  )
}

/** Floating "回到底部" / "N 条新消息" button, as in MessageList. */
export function RoomJumpToLatest({ away, unseen, onJump }: { away: boolean; unseen: number; onJump: () => void }) {
  useDesktopLocale()
  if (!away) return null
  const label = unseen > 0
    ? desktopCopy('{0} 条新消息', '{0} new messages', [String(unseen)])
    : desktopCopy('回到底部', 'Jump to latest')
  return (
    <button
      type="button"
      onClick={onJump}
      aria-label={label}
      title={label}
      className={cn(
        'press absolute bottom-3 left-1/2 z-10 flex h-8 -translate-x-1/2 animate-pop-lift items-center gap-1.5 rounded-full shadow-float',
        unseen > 0
          ? 'bg-accent-600 px-3 text-[13px] text-white hover:bg-accent-700'
          : 'w-8 justify-center border-[0.5px] border-line-strong bg-main text-ink-secondary hover:text-ink'
      )}
    >
      <ArrowDown className="size-4" aria-hidden />
      {unseen > 0 && <span className="tabular-nums">{label}</span>}
    </button>
  )
}

/** Date line between days ("今天" / "昨天" / a date). */
export function RoomDayDivider({ at }: { at: number }) {
  return (
    <div role="separator" className="flex items-center justify-center text-caption text-ink-muted">
      {formatDayLabel(at)}
    </div>
  )
}
