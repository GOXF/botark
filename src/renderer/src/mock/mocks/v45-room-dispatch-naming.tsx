import { useState, type ReactNode } from 'react'
import { ChevronRight, Route } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { SegmentedControl } from '@/components/ui/SegmentedControl'

/**
 * v45：#68 发言模式改名 + 群顶部一行「现在怎么派人」（方案 docs/plans/rooms/feat-rooms-dispatch-naming.md）。
 * 左 = 群设置「编排 · 调度」：「自主接力 / 手动 @」改成「自动派人 / 手动派人」，工作流里的「接力」不变。
 * 右 = 群顶部：标题栏下一行灰字写当前组合，点一下打开群设置「编排」。四种常见组合各一行。
 * 只改文案，`mode` 存的值不变，不用迁移。
 */
function Column({ title, width, children }: { title: string; width: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

type Mode = 'auto' | 'manual' | 'admin'

function ModeControl({ labels }: { labels: [string, string, string] }) {
  const [mode, setMode] = useState<Mode>('auto')
  return (
    <SegmentedControl<Mode> value={mode} onValueChange={setMode} fullWidth size="xs" aria-label="发言模式"
      options={[{ value: 'auto', label: labels[0] }, { value: 'manual', label: labels[1] }, { value: 'admin', label: labels[2] }]} />
  )
}

function Settings({ labels, route, workflow }: { labels: [string, string, string]; route: string; workflow: string }) {
  return (
    <Section title="调度">
      <div className="flex flex-col gap-2.5 text-[12px]">
        <ModeControl labels={labels} />
        <div className="flex flex-col gap-1">
          <span className="text-ink-secondary">派人方式</span>
          <p className="text-[11px] text-ink-muted">{route}</p>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-ink-secondary">协作方式</span>
          <p className="text-[11px] text-ink-muted">{workflow}</p>
        </div>
      </div>
    </Section>
  )
}

/** 待写：群标题栏下的那一行。 */
function DispatchLine({ title, parts, note }: { title: string; parts: string[]; note?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-10 items-center justify-center rounded-full border-[0.5px] border-line-strong bg-main px-4 text-[14px] font-medium text-ink shadow-float">
        {title}
      </div>
      <button type="button" title="打开群设置 · 编排"
        className="press group mx-auto flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] text-ink-muted hover:bg-hover hover:text-ink-secondary">
        <Route className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{parts.join(' · ')}</span>
        {note && <span className="shrink-0 text-ink-faint">· {note}</span>}
        <ChevronRight className="size-3 shrink-0 opacity-0 group-hover:opacity-100" aria-hidden />
      </button>
    </div>
  )
}

export function V45RoomDispatchNamingMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="群设置 · 现在" width={340}>
          <Settings labels={['自主接力', '手动 @', '群管理员']}
            route="手动 @ 只按 @ 和引用派人，派人方式暂不生效。改回「自主接力」后可选。"
            workflow="照现在的方式：自主接力或手动 @，总控兜底。" />
        </Column>
        <Column title="群设置 · 方案：改名" width={340}>
          <Settings labels={['自动派人', '手动派人', '群管理员']}
            route="手动派人只按 @ 和引用派人，派人方式暂不生效。改回「自动派人」后可选。"
            workflow="默认：按上面的发言模式派人，总控兜底。工作流里的「接力」是另一回事：成员 @ 谁就接给谁。" />
        </Column>
        <Column title="群顶部 · 方案：一行写清现在怎么派人" width={420}>
          <DispatchLine title="周报" parts={['自动派人', '按专长', '总控 @Grok（备用 @Dot）']} />
          <DispatchLine title="上线检查" parts={['手动派人', '默认']} note="@ 谁谁回，不 @ 没人回" />
          <DispatchLine title="竞品调研" parts={['并行', '所有在线成员各答一份']} note="总控不参与" />
          <DispatchLine title="发布群" parts={['群管理员 @Kimi 分派']} note="协作方式暂不生效" />
        </Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">
        英文：Auto-assign / Manual。顶部这行在标题栏下面一直显示，字很淡；点它打开群设置「编排」。总控页（全局管理员）不显示这一行。
      </p>
    </div>
  )
}
