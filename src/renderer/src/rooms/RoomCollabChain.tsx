import { useState } from 'react'
import { ChevronRight, Loader2, Workflow } from 'lucide-react'
import { cn } from '@/lib/cn'
import { HOP_TAG, chainSummary, foldChain, hopLabel, type ChainHop } from './collabChain'

/**
 * GOXF #103 本轮协作链（效果图 v41-room-collab-chain）。
 * - ChainHops：运行条上的一串胶囊，点一棒跳到那条消息。
 * - RoomChainDone：一轮结束后用户消息下的一行灰字，点开显示整条链。
 */
export function jumpToRoomMessage(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-room-message-id="${CSS.escape(id)}"]`)
  if (!el) return
  el.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  el.animate([{ backgroundColor: 'var(--color-accent-100)' }, { backgroundColor: 'transparent' }], { duration: 1400, easing: 'ease-out' })
}

function HopPill({ hop }: { hop: ChainHop }) {
  const tag = HOP_TAG[hop.state]
  const body = (
    <>
      {hop.state === 'live' && <Loader2 className="size-3 animate-spin" aria-hidden />}
      @{hop.name}
      {tag && <span className={hop.state === 'failed' ? 'text-status-error-ink' : 'text-ink-muted'}>{tag}</span>}
    </>
  )
  const cls = cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[12px]',
    hop.state === 'live' ? 'bg-surface text-ink shadow-soft' : 'text-ink-secondary',
    (hop.state === 'queued' || hop.state === 'courtesy') && 'text-ink-muted')
  return hop.messageId
    ? <button type="button" title="跳到这条消息" onClick={() => jumpToRoomMessage(hop.messageId!)} className={cn(cls, 'hover:bg-surface')}>{body}</button>
    : <span className={cls}>{body}</span>
}

export function ChainHops({ hops }: { hops: ChainHop[] }) {
  return (
    <span data-testid="room-chain" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
      <span className="mr-1 shrink-0">本轮</span>
      {foldChain(hops).map((item, i) => (
        <span key={i} className="flex shrink-0 items-center gap-0.5">
          {i > 0 && <ChevronRight className="size-3 text-ink-muted" aria-hidden />}
          {'fold' in item
            ? <span title={item.names.join(' → ')} className="px-1 text-[12px] text-ink-muted">…+{item.fold}</span>
            : <HopPill hop={item} />}
        </span>
      ))}
    </span>
  )
}

export function RoomChainDone({ hops }: { hops: ChainHop[] }) {
  const [open, setOpen] = useState(false)
  if (hops.length < 2) return null
  return (
    <div className="flex max-w-[76%] flex-col items-end gap-1">
      <button type="button" data-testid="room-chain-done" onClick={() => setOpen(!open)} aria-expanded={open}
        className="flex max-w-full items-center gap-1.5 px-1 text-[12px] text-ink-muted hover:text-ink-secondary">
        <Workflow className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{chainSummary(hops)}</span>
        <ChevronRight className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} aria-hidden />
      </button>
      {open && (
        <ol className="flex flex-col items-end gap-0.5 px-1 text-[12px] text-ink-secondary">
          {hops.map((hop, i) => (
            <li key={i}>
              {hop.messageId
                ? <button type="button" onClick={() => jumpToRoomMessage(hop.messageId!)} className="hover:text-ink">{i + 1}. {hopLabel(hop)}</button>
                : <span>{i + 1}. {hopLabel(hop)}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
