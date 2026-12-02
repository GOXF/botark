import type { ReactNode } from 'react'
import { Archive, ExternalLink, Loader2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { IconButton } from '@/components/ui/IconButton'
import { cn } from '@/lib/cn'

/**
 * v31：Hark 右栏「项目」行。现在：右侧给四个悬停图标留了空位，没悬停时名字也被截短。
 * A：没悬停时名字和状态铺满；悬停时图标浮在右侧盖住下面的字，左边一小段渐隐过渡。
 * B：同样铺满；悬停时只出一个「⋯」，点开再选 重命名 / 在线预览 / 归档 / 删除。
 */
type Work = 'working' | 'done' | undefined
interface P { title: string; work: Work; main?: boolean; current?: boolean; hover?: boolean }
const ROWS: P[] = [
  { title: '慈云服务器接入与体检', work: 'working' },
  { title: '代理 VPS 线路整理', work: 'done' },
  { title: '甲骨文云账号迁移', work: 'done', hover: true },
  { title: '东京节点测速对比', work: 'working', current: true },
  { title: '主会话', work: undefined, main: true }
]

const Dot = ({ work, current }: { work: Work; current?: boolean }) =>
  work === 'working' ? <Loader2 className="size-3 shrink-0 animate-spin text-status-busy" />
    : <span className={cn('size-1.5 shrink-0 rounded-full', work === 'done' ? 'bg-status-attention' : current ? 'bg-accent-600' : 'bg-ink-faint')} />
const Label = ({ work }: { work: Work }) =>
  work === 'working' ? <span className="shrink-0 text-[10.5px] font-medium text-status-busy-ink">工作中</span>
    : work === 'done' ? <span className="shrink-0 text-[10.5px] font-medium text-status-attention-ink">完成</span> : null
const Tag = () => <span className="shrink-0 rounded-full bg-hover px-1.5 text-[10px] leading-4 text-ink-muted">默认</span>
const Icons = () => (
  <>
    <IconButton size="sm" label="重命名"><Pencil /></IconButton>
    <IconButton size="sm" label="在线预览"><ExternalLink /></IconButton>
    <IconButton size="sm" label="归档"><Archive /></IconButton>
    <IconButton size="sm" label="删除"><Trash2 /></IconButton>
  </>
)
const rowBg = (p: P) => (p.current ? 'bg-active' : p.hover ? 'bg-hover' : '')
const Name = ({ p }: { p: P }) => (
  <span className={cn('min-w-0 flex-1 truncate text-[12.5px] text-ink', p.current ? 'font-semibold' : 'font-medium')}>{p.title}</span>
)

function Now({ p }: { p: P }) {
  return (
    <li className={cn('flex items-center gap-2 rounded-xl px-2 py-1.5', rowBg(p))}>
      <span className="flex min-w-0 flex-1 items-center gap-2"><Dot work={p.work} current={p.current} /><Name p={p} /><Label work={p.work} />{p.main && <Tag />}</span>
      {!p.main && <span className={cn('flex shrink-0 items-center gap-0.5', p.hover ? 'opacity-100' : 'opacity-0')}><Icons /></span>}
    </li>
  )
}

function PlanA({ p }: { p: P }) {
  // Same classes as HarkProjects (mask fade under floating actions); `hover` forces the hover look.
  const mask = 'linear-gradient(to left, transparent 124px, black calc(124px + 22px))'
  return (
    <li className={cn('relative flex items-center gap-2 rounded-xl px-2 py-1.5', rowBg(p))}>
      <span className="flex min-w-0 flex-1 items-center gap-2" style={!p.main && p.hover ? { maskImage: mask } : undefined}>
        <Dot work={p.work} current={p.current} /><Name p={p} /><Label work={p.work} />{p.main && <Tag />}
      </span>
      {!p.main && <span className={cn('absolute inset-y-0 right-1.5 flex items-center gap-0.5', p.hover ? 'opacity-100' : 'opacity-0')}><Icons /></span>}
    </li>
  )
}

function PlanB({ p, open }: { p: P; open?: boolean }) {
  return (
    <li className={cn('relative flex items-center gap-2 rounded-xl px-2 py-1.5', rowBg(p))}>
      <Dot work={p.work} current={p.current} /><Name p={p} /><Label work={p.work} />{p.main && <Tag />}
      {!p.main && p.hover && <IconButton size="sm" label="更多" className="-my-1 -mr-1"><MoreHorizontal /></IconButton>}
      {open && (
        <div className="absolute top-full right-0 z-10 mt-1 flex w-32 flex-col rounded-xl border border-line-strong bg-main p-1 text-[12.5px] shadow-toast">
          {[['重命名', Pencil], ['在线预览', ExternalLink], ['归档', Archive], ['删除', Trash2]].map(([t, I]) => {
            const Icon = I as typeof Pencil
            return <span key={t as string} className={cn('flex items-center gap-2 rounded-lg px-2 py-1.5', t === '删除' ? 'text-status-error' : 'text-ink')}><Icon className="size-3.5" />{t as string}</span>
          })}
        </div>
      )}
    </li>
  )
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[262px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="rounded-2xl border border-line bg-canvas p-2">
        <div className="mb-1.5 px-1 text-[11px] text-ink-muted">项目 (5) · 第 3 行为鼠标悬停</div>
        <ul className="flex flex-col gap-0.5">{children}</ul>
      </div>
    </div>
  )
}

export function V31ProjectRowMock() {
  return (
    <div className="flex flex-col gap-4 pb-36">
      <div className="flex gap-6">
        <Column title="现在">{ROWS.map((p) => <Now key={p.title} p={p} />)}</Column>
        <Column title="A：悬停时图标盖住右侧（推荐）">{ROWS.map((p) => <PlanA key={p.title} p={p} />)}</Column>
        <Column title="B：悬停只出「⋯」，点开选">{ROWS.map((p) => <PlanB key={p.title} p={p} open={p.hover} />)}</Column>
      </div>
      <div className="px-1 text-[12px] text-ink-secondary">A、B 没悬停时都一样：名字铺满，状态贴右边。A 一步到位；B 更干净，但多点一下。</div>
    </div>
  )
}
