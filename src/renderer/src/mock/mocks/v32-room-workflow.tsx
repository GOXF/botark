import type { ReactNode } from 'react'
import { FileText, Repeat2 } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { BotAvatar } from '@/components/ui/Avatar'
import { NumberStepper } from '@/components/ui/Controls'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { cn } from '@/lib/cn'
import type { RoomWorkflow } from '@/rooms/roomWorkflow'

/**
 * v32：群聊协作工作流（PR #55）。
 * 左 = 群设置「调度」里多一行「协作方式」：默认 / 并行 / 评审 / 接力，选中后下面一句话说明；接力多一个「最多跳数」。
 * 右 = 消息流：成员名后面一个阶段小标签（并行 / 初稿 / 审阅 #1 / 定稿 / 接力起点 / 接力 #1）。
 */
const HINTS: Record<RoomWorkflow, string> = {
  default: '照现在的方式：自主接力或手动 @，总控兜底。',
  parallel: '@全体 或不 @ 时，所有在线成员同时、各自独立回答。',
  review: '按成员顺序：第 1 位出初稿 → 中间挑漏洞 → 最后一位定稿。',
  relay: '成员回复里 @ 谁就接给谁，每跳最多 2 人，走过的人不再点。'
}

function Panel({ workflow }: { workflow: RoomWorkflow }) {
  return (
    <div className="w-[300px] rounded-2xl border border-line bg-main py-2">
      <Section title="调度" pinned>
        <div className="flex flex-col gap-2.5 text-[12px]">
          <SegmentedControl value="auto" onValueChange={() => {}} fullWidth size="xs"
            options={[{ value: 'auto', label: '自主接力' }, { value: 'manual', label: '手动 @' }, { value: 'admin', label: '群管理员' }]} />
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] text-ink-secondary">协作方式</span>
            <SegmentedControl<RoomWorkflow> value={workflow} onValueChange={() => {}} fullWidth size="xs" aria-label="协作方式"
              options={[{ value: 'default', label: '默认' }, { value: 'parallel', label: '并行' }, { value: 'review', label: '评审' }, { value: 'relay', label: '接力' }]} />
            <p className="text-[11px] text-ink-muted">{HINTS[workflow]}</p>
          </div>
          {workflow === 'relay' && (
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-ink-secondary">最多跳数</span>
              <NumberStepper value={2} onChange={() => {}} min={1} max={3} suffix="跳" aria-label="最多跳数" />
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-ink-secondary">单轮上限</span>
            <NumberStepper value={8} onChange={() => {}} min={1} max={24} suffix="轮" aria-label="单轮上限" />
          </div>
        </div>
      </Section>
    </div>
  )
}

function Stage({ label, final }: { label: string; final?: boolean }) {
  return (
    <span className={cn(
      'inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium',
      final ? 'bg-accent-50 text-accent-700 dark:text-accent-400' : 'bg-sunken text-ink-secondary'
    )}>{label}</span>
  )
}

function Human({ text }: { text: string }) {
  return (
    <div className="flex w-full justify-end">
      <div className="max-w-[76%] rounded-[20px] bg-bubble-user px-4 py-2.5 text-[14px] leading-[22px] break-words text-main">{text}</div>
    </div>
  )
}

function Reply({ name, seed, stage, final, text, note }: { name: string; seed: string; stage: string; final?: boolean; text: string; note?: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <BotAvatar emoji="🤖" seed={seed} platformId="meta-muse" size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink">{name}<Stage label={stage} final={final} /></span>
        <div className="w-fit rounded-2xl bg-bubble px-4 py-2.5 text-[13px] leading-5 text-ink">{text}</div>
        {note && <span className="inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">{note}</span>}
      </div>
    </div>
  )
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[440px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

export function V32RoomWorkflowMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <div className="flex flex-col gap-2">
          <div className="px-1 text-[13px] font-semibold text-ink">群设置 · 评审 / 接力</div>
          <Panel workflow="review" />
          <Panel workflow="relay" />
        </div>
        <Column title="评审：初稿 → 审阅 → 定稿">
          <Human text="写一份 v0.19 的发布说明" />
          <Reply name="文案" seed="b" stage="初稿" text="v0.19 主要更新：群聊支持并行、评审、接力三种协作方式……" />
          <Reply name="码农" seed="a" stage="审阅 #1" text="1. 漏了「同账号仍串行」；2. 接力的跳数上限要写清楚。"
            note={<><FileText className="size-3" aria-hidden />前稿 1,840 字，已作为附件 review-stage-1.md 发给 @码农</>} />
          <Reply name="主编" seed="c" stage="定稿" final text="（定稿）v0.19 发布说明：……已采纳 @码农 的两条意见。" />
        </Column>
        <Column title="接力 / 并行">
          <Human text="@调研 查一下竞品定价，需要的话接给别人" />
          <Reply name="调研" seed="c" stage="接力起点" text="三家定价已拉齐。@分析 请算一下价差，@文案 准备一段对比文案。" />
          <Reply name="分析" seed="a" stage="接力 #1" text="价差 12%–30%，表格见上。" note={<><Repeat2 className="size-3" aria-hidden />收到 @调研 回复的前 600 字</>} />
          <Reply name="文案" seed="b" stage="接力 #1" text="对比文案：……" />
          <Human text="@全体 各用一句话评价这个方案" />
          <Reply name="码农" seed="a" stage="并行" text="可行，先上并行模式。" />
          <Reply name="主编" seed="d" stage="并行" text="评审模式最有用。" />
        </Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">默认 = 现有调度不变。有群管理员时协作方式不生效（灰掉，文案说明）。定稿用强调色标签，其余阶段用中性标签；附件/截断说明在气泡下一行。</p>
    </div>
  )
}
