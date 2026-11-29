import type { BoardColumn } from '@/lib/boardStatus'
import { BOARD_COLUMNS } from '@/lib/boardStatus'
import { cn } from '@/lib/cn'
import type { MemberStatus } from './memberStatus'

const CHIP: Record<BoardColumn, string> = {
  run: 'bg-status-busy/15 text-status-busy-ink',
  wait: 'bg-status-attention/15 text-status-attention-ink',
  done: 'bg-status-online/15 text-status-online-ink',
  fail: 'bg-status-error/15 text-status-error-ink',
  idle: 'bg-hover text-ink-muted'
}

/** GOXF v24: the member's state chip, same words as the 任务 board. */
export function MemberStatusChip({ column }: { column: BoardColumn }) {
  const label = BOARD_COLUMNS.find((c) => c.id === column)?.label ?? column
  return <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-medium', CHIP[column])}>{label}</span>
}

/** Second line of a member row: the state chip, then what it is doing, or `fallback` (platform · account) when idle. */
export function MemberStatusLine({ status, fallback }: { status?: MemberStatus; fallback: string }) {
  const line = status?.line
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {status && <MemberStatusChip column={status.column} />}
      <p className={cn('min-w-0 truncate text-[11px]', status?.column === 'run' && line ? 'shimmer-text' : 'text-ink-muted')} title={line ? `${line}\n${fallback}` : undefined}>
        {line ?? fallback}
      </p>
    </div>
  )
}
