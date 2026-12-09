import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { NumberStepper, SwitchPill } from '@/components/ui/Controls'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import type { CollabRoom } from './model'
import { updateRoomConfig, useRooms } from './roomStore'
import {
  DAILY_CAP_DEFAULT, DAILY_CAP_MAX, DAILY_CAP_MIN, ROUND_MINUTES_DEFAULT, ROUND_MINUTES_MAX, ROUND_MINUTES_MIN,
  formatWait, memberTotals, todayTotals, todayUsage, usageLine
} from './usage'

/** GOXF #77 (效果图 v44-room-usage-budget): one switchable budget row. Off = 不限 (default). */
function BudgetRow({ label, value, onChange, min, max, fallback, suffix }: {
  label: string; value: number | undefined; onChange: (v: number | undefined) => void
  min: number; max: number; fallback: number; suffix: string
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-secondary">{label}</span>
      <div className="flex items-center gap-2">
        {value !== undefined && (
          <NumberStepper value={value} onChange={onChange} min={min} max={max} suffix={suffix} aria-label={label} />
        )}
        <SwitchPill checked={value !== undefined} size="sm" aria-label={label}
          onCheckedChange={(on) => onChange(on ? fallback : undefined)} />
      </div>
    </div>
  )
}

/** GOXF #77: 「本群每天」「单轮最长」 under 每人每小时 in 群设置 · 调度. */
export function RoomBudgetSettings({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  return (
    <>
      <BudgetRow label={desktopCopy('本群每天', 'Per day')} value={room.dailyCap}
        onChange={(dailyCap) => updateRoomConfig(room.id, { dailyCap })}
        min={DAILY_CAP_MIN} max={DAILY_CAP_MAX} fallback={DAILY_CAP_DEFAULT} suffix={desktopCopy('条', '')} />
      <BudgetRow label={desktopCopy('单轮最长', 'Longest round')} value={room.roundMinutes}
        onChange={(roundMinutes) => updateRoomConfig(room.id, { roundMinutes })}
        min={ROUND_MINUTES_MIN} max={ROUND_MINUTES_MAX} fallback={ROUND_MINUTES_DEFAULT} suffix={desktopCopy('分钟', ' min')} />
      {(room.dailyCap !== undefined || room.roundMinutes !== undefined) && (
        <p className="text-[11px] text-ink-muted">
          {desktopCopy('到上限先停下问你，不会悄悄丢消息。你自己发的不算在内。',
            'At a limit the room stops and asks you; nothing is dropped. Your own messages don\'t count.')}
        </p>
      )}
    </>
  )
}

function Cell({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-right tabular-nums', className)}>{children}</span>
}

/** GOXF #77: 「用量」 section in 群设置 · 编排 — one summary line, the per-member table behind it. */
export function RoomUsageSection({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  const [open, setOpen] = useState(false)
  const round = useRooms((s) => s.roundUsage?.[room.id])
  const now = Date.now()
  const total = todayTotals(room.usage, now)
  const today = todayUsage(room.usage, now)
  const sub: string[] = []
  if (round) {
    sub.push(desktopCopy('这一轮 {0} 条', 'This round {0}', [round.sent]))
  }
  if (room.dailyCap !== undefined) {
    sub.push(desktopCopy('本群每天上限还剩 {0} 条', '{0} left of the daily limit', [Math.max(0, room.dailyCap - total.sent)]))
  }
  const rows = room.members.filter((m) => today[m.botId])
  const grid = 'grid grid-cols-[1fr_44px_76px_36px] gap-2'
  return (
    <Section title={desktopCopy('用量', 'Usage')}>
      <div className="flex flex-col gap-2 text-[12px]">
        <button type="button" onClick={() => setOpen(!open)} disabled={!rows.length} aria-expanded={open}
          className="press flex items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left enabled:hover:bg-hover">
          <span className="text-[13px] text-ink">{usageLine(total)}</span>
          {rows.length > 0 && (
            <ChevronDown className={cn('size-3.5 shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} aria-hidden />
          )}
        </button>
        {sub.length > 0 && <div className="px-1 text-ink-muted">{sub.join(' · ')}</div>}
        {open && rows.length > 0 && (
          <div className="flex flex-col rounded-xl border border-line bg-surface">
            <div className={cn(grid, 'border-b border-line px-3 py-1.5 text-[11px] text-ink-muted')}>
              <span>{desktopCopy('成员', 'Member')}</span>
              <Cell>{desktopCopy('发出', 'Sent')}</Cell>
              <Cell>{desktopCopy('平均等待', 'Avg wait')}</Cell>
              <Cell>{desktopCopy('失败', 'Failed')}</Cell>
            </div>
            {rows.map((m) => {
              const t = memberTotals(today[m.botId])
              return (
                <div key={m.botId} className={cn(grid, 'px-3 py-1.5')}>
                  <span className="truncate text-ink">{m.name}</span>
                  <Cell className="text-ink-secondary">{t.sent}</Cell>
                  <Cell className="text-ink-secondary">{formatWait(t.avgWaitMs)}</Cell>
                  <Cell className={t.failed ? 'text-status-error' : 'text-ink-muted'}>{t.failed}</Cell>
                </div>
              )
            })}
          </div>
        )}
        <p className="px-1 text-[11px] text-ink-muted">
          {desktopCopy('只数 BotArk 发出去的，存在本机，保留 30 天。不读平台的额度页面。',
            'Counts only what BotArk sent. Kept on this computer for 30 days; platform quota pages are never read.')}
        </p>
      </div>
    </Section>
  )
}
