import type { ReactNode } from 'react'
import { ArrowUpRight, Check, FolderInput, RefreshCw, Replace, Search, TriangleAlert, UserRoundCog } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

/**
 * v46：#84 换人接手（方案 docs/plans/rooms/feat-rooms-member-rebind.md）。
 * 左 = 右栏成员区：失败的成员下面多一个「换一个 Bot 接手」；悬停按钮里也多一个同样的入口。
 * 中 = 选择器：只列在线、平台可用的 Bot；保留座位（角色、进度、未读位置），只换人。
 * 右 = 群里：一条灰色系统行「@Muse 由 @Grok 接手」，接手后第一条回复名字后带「接手 Muse」。
 */
function Column({ title, width, children }: { title: string; width: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function Face({ emoji, dim }: { emoji: string; dim?: boolean }) {
  return <span className={cn('grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-[14px]', dim && 'opacity-50')}>{emoji}</span>
}

function HoverActions({ rebind }: { rebind?: boolean }) {
  const icon = 'press-icon grid size-6 place-items-center rounded-full text-ink-muted hover:bg-active hover:text-ink'
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {rebind && (
        <button type="button" title="换一个 Bot 接手" className={cn(icon, 'bg-active text-ink')}><UserRoundCog className="size-3.5" /></button>
      )}
      <button type="button" title="打开" className={icon}><ArrowUpRight className="size-3.5" /></button>
      <button type="button" title="移动到其他群组" className={icon}><FolderInput className="size-3.5" /></button>
    </div>
  )
}

function Members() {
  return (
    <Section title="成员 · 3">
      <div className="flex flex-col gap-1">
        <div className="flex items-start gap-2.5 rounded-xl px-2 py-2">
          <Face emoji="🐱" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[13px] font-medium text-ink">Muse</p>
              <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-status-attention/12 px-2 text-[11px] font-medium text-status-attention-ink [&_svg]:size-3">
                <TriangleAlert aria-hidden />额度不足
              </span>
            </div>
            <div className="mt-0.5 flex flex-col items-start gap-1.5">
              <p className="text-[12px] text-ink-muted">等额度恢复，或换一个 Bot 接着做（角色和进度保留）</p>
              <div className="flex gap-1.5">
                <Button size="sm"><Replace aria-hidden />换一个 Bot 接手</Button>
                <Button size="sm" variant="ghost"><RefreshCw aria-hidden />重试</Button>
              </div>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl bg-hover px-2 py-2">
          <Face emoji="🦊" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">Kimi</p>
            <p className="truncate text-[12px] text-ink-muted">Kimi · 角色：写文案</p>
          </div>
          <HoverActions rebind />
        </div>
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <Face emoji="🤖" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">码农</p>
            <p className="truncate text-[12px] text-ink-muted">Codex · 正在回复…</p>
          </div>
        </div>
      </div>
      <p className="px-2 text-[11px] text-ink-faint">悬停任一成员都有「换一个 Bot 接手」；正在回复的成员要先停下才能换。</p>
    </Section>
  )
}

function Picker() {
  const rows: { emoji: string; name: string; sub: string; pick?: boolean; off?: string }[] = [
    { emoji: '⚡', name: 'Grok', sub: 'Grok · 在线', pick: true },
    { emoji: '🌙', name: 'Dot', sub: 'Hark · 在线' },
    { emoji: '🐳', name: 'DeepSeek', sub: 'DeepSeek · 在线' },
    { emoji: '🦊', name: 'Kimi', sub: '已在群里', off: '已在群里' },
    { emoji: '🐼', name: '豆包', sub: '未登录', off: '未登录' }
  ]
  return (
    <div className="flex flex-col gap-3 rounded-2xl border-[0.5px] border-line-strong bg-surface p-3 shadow-float">
      <div className="flex flex-col gap-0.5 px-1">
        <p className="text-[14px] font-medium text-ink">换一个 Bot 接手 @Muse</p>
        <p className="text-[12px] text-ink-muted">座位保留：角色「找资料」、这一轮进度、读到哪里。新 Bot 第一次发言时会收到交接说明。</p>
      </div>
      <div className="flex h-8 items-center gap-2 rounded-lg border border-line-strong px-2.5 text-[12px] text-ink-faint">
        <Search className="size-3.5" aria-hidden />搜索 Bot
      </div>
      <div className="flex flex-col">
        {rows.map((r) => (
          <div key={r.name} className={cn('flex items-center gap-2.5 rounded-lg px-2 py-1.5', r.pick && 'bg-active', r.off && 'opacity-50')}>
            <Face emoji={r.emoji} dim={Boolean(r.off)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] text-ink">{r.name}</p>
              <p className="truncate text-[11px] text-ink-muted">{r.sub}</p>
            </div>
            {r.pick && <Check className="size-4 text-accent-600" aria-hidden />}
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost">取消</Button>
        <Button size="sm" variant="primary">让 Grok 接手</Button>
      </div>
    </div>
  )
}

function Chat() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5">
        <Face emoji="🐱" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] font-medium text-ink">Muse</span>
          <div className="rounded-2xl bg-sunken px-3.5 py-2 text-[13px] text-ink">竞品 A、B 的定价已整理，C 还没查完…</div>
        </div>
      </div>
      <div className="flex items-center justify-center gap-1.5 text-[12px] text-ink-muted">
        <UserRoundCog className="size-3.5" aria-hidden />@Muse 由 @Grok 接手 · 角色和进度已保留
      </div>
      <div className="flex justify-end">
        <div className="rounded-2xl bg-ink px-3.5 py-2 text-[13px] text-main">接着查完 C</div>
      </div>
      <p className="-mt-3 text-right text-[11px] text-ink-muted">交给 @Grok · 接手 @Muse</p>
      <div className="flex items-start gap-2.5">
        <Face emoji="⚡" />
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-medium text-ink">Grok</span>
            <span className="rounded-full bg-sunken px-1.5 py-0.5 text-[10px] text-ink-secondary">接手 Muse</span>
          </div>
          <div className="rounded-2xl bg-sunken px-3.5 py-2 text-[13px] text-ink">好的，接着 Muse 的进度：A、B 已有，我补上 C 的定价。</div>
        </div>
      </div>
    </div>
  )
}

export function V46RoomMemberRebindMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="右栏成员区 · 入口" width={360}><Members /></Column>
        <Column title="选择器 · 只列在线可用的 Bot" width={340}><Picker /></Column>
        <Column title="群里 · 换人之后" width={400}><Chat /></Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">
        英文：Hand over to another Bot / @Muse handed over to @Grok。换人只换座位上的 Bot，不新建成员；想换回来再点一次即可。
      </p>
    </div>
  )
}
