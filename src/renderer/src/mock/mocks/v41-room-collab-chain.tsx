import type { ReactNode } from 'react'
import { ChevronRight, Loader2, Pause, Square, Workflow } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import type { CollabRoom, RoomMember } from '@/rooms/model'
import { RoomRunButtons, RoomRunStatusStrip } from '@/rooms/RoomRunControls'
import { useRooms } from '@/rooms/roomStore'

/**
 * v41：本轮协作链视图（方案 #103，Tigerose / Orca 的协作链）。
 * 左 = 现在：真 RoomRunStatusStrip + RoomRunButtons（只看得到当前谁在写）。
 * 右 = 方案：同一条运行条上把本轮每一棒排成链（待写的新组件），右侧仍是现有「暂停 / 停止」；
 *      一轮结束后收起成用户消息下一行灰字，点开看全链。
 */
const member = (botId: string, name: string): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform: 'grok' } as RoomMember)
const MEMBERS = [member('g', 'Grok'), member('d', 'Dot'), member('k', 'Kimi'), member('h', 'Hermes')]
useRooms.setState({
  rooms: [{ id: 'mock', title: '周报', members: MEMBERS, messages: [], mode: 'auto', limit: 8, brief: '' } as CollabRoom],
  speakers: { mock: 'Kimi' },
  turnProgress: { mock: { turn: 3, limit: 8 } }
} as never)

type Hop = { name: string; state: 'done' | 'live' | 'queued' | 'failed' | 'courtesy' | 'fold' }
// 实际 6 棒：Grok → Dot(客套) → Hermes(失败) → Grok → Kimi(回复中) → Grok(排队)；放不下时留第一棒和最后三棒，中间折成「…+2」。
const RUNNING: Hop[] = [
  { name: 'Grok', state: 'done' }, { name: '+2', state: 'fold' },
  { name: 'Grok', state: 'done' }, { name: 'Kimi', state: 'live' }, { name: 'Grok', state: 'queued' }
]
const TAG: Record<Hop['state'], string | undefined> = { done: undefined, live: undefined, queued: '排队', failed: '失败', courtesy: '客套', fold: undefined }

function HopPill({ hop }: { hop: Hop }) {
  if (hop.state === 'fold') return <span title="@Dot 客套 → @Hermes 失败" className="px-1 text-[12px] text-ink-muted">…{hop.name}</span>
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[12px]',
      hop.state === 'live' ? 'bg-surface text-ink shadow-soft' : 'text-ink-secondary',
      (hop.state === 'queued' || hop.state === 'courtesy') && 'text-ink-muted')}>
      {hop.state === 'live' && <Loader2 className="size-3 animate-spin" aria-hidden />}
      @{hop.name}
      {TAG[hop.state] && <span className={cn(hop.state === 'failed' ? 'text-status-error-ink' : 'text-ink-muted')}>{TAG[hop.state]}</span>}
    </span>
  )
}

function Chain({ hops }: { hops: Hop[] }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden">
      <span className="mr-1 shrink-0">本轮</span>
      {hops.map((hop, i) => (
        <span key={i} className="flex shrink-0 items-center gap-0.5">
          {i > 0 && <ChevronRight className="size-3 text-ink-muted" aria-hidden />}
          <HopPill hop={hop} />
        </span>
      ))}
    </span>
  )
}

/** 待写：运行条上的协作链。 */
function ChainStrip() {
  return (
    <div role="status" className="flex h-8 items-center gap-2 rounded-xl bg-hover pr-0.5 pl-3 text-[12px] text-ink-secondary">
      <Chain hops={RUNNING} />
      <Button size="sm"><Pause aria-hidden />暂停</Button>
      <Button size="sm" variant="ghost"><Square aria-hidden />停止</Button>
    </div>
  )
}

/** 待写：一轮结束后，用户消息下的一行。 */
function ChainDone() {
  return (
    <div className="flex items-center justify-end gap-1.5 px-1 text-[12px] text-ink-muted">
      <Workflow className="size-3.5" aria-hidden />
      <span>本轮 5 棒：@Grok → @Dot（客套）→ @Hermes（失败）→ @Grok → @Kimi</span>
      <ChevronRight className="size-3.5" aria-hidden />
    </div>
  )
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[620px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

export function V41RoomCollabChainMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="运行中 · 现在">
          <div className="flex justify-end gap-1"><RoomRunButtons roomId="mock" /></div>
          <RoomRunStatusStrip roomId="mock" />
        </Column>
        <Column title="运行中 · 方案：本轮每一棒排成链">
          <ChainStrip />
          <p className="px-1 text-[12px] text-ink-muted">点某一棒跳到那条消息；放不下时留第一棒和最后三棒，中间折成「…+N」，悬停看折掉的。停止仍是现有的整轮中止。</p>
        </Column>
      </div>
      <Column title="一轮结束后 · 方案：收起成用户消息下的一行">
        <div className="flex justify-end">
          <div className="rounded-2xl bg-ink px-4 py-2.5 text-[14px] text-surface">写个三段周报</div>
        </div>
        <ChainDone />
      </Column>
    </div>
  )
}
