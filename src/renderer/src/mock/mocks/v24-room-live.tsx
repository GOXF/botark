import type { ReactNode } from 'react'
import { BotAvatar } from '@/components/ui/Avatar'
import { Section } from '@/components/info/Section'
import { cn } from '@/lib/cn'

/**
 * v24：群聊里看得见每个成员在干嘛。
 * 左 = 中间聊天区（现在 / 方案）：「正在回复…」→ 实时一行 + 已写出的内容。
 * 右 = 右侧「成员」（现在 / 方案）：每人一个状态标签，在忙的下面一行写它此刻在做什么。
 */
type Col = 'run' | 'wait' | 'done' | 'idle' | 'fail'
const CHIP: Record<Col, { label: string; cls: string }> = {
  run: { label: '进行中', cls: 'bg-status-busy/15 text-status-busy-ink' },
  wait: { label: '等你处理', cls: 'bg-status-attention/15 text-status-attention-ink' },
  done: { label: '刚完成', cls: 'bg-status-online/15 text-status-online-ink' },
  fail: { label: '失败', cls: 'bg-status-error/15 text-status-error-ink' },
  idle: { label: '空闲', cls: 'bg-hover text-ink-muted' }
}
const MEMBERS: Array<{ name: string; col: Col; line?: string; seed: string }> = [
  { name: '自动化总控', col: 'run', line: '正在检查代码仓库。', seed: 'a' },
  { name: '售后', col: 'run', line: '正在对照抖店售后状态枚举…', seed: 'b' },
  { name: '客服', col: 'wait', line: '需要你：确认登录验证码', seed: 'c' },
  { name: '评价', col: 'done', line: '刚完成：差评回复草稿 3 条', seed: 'd' },
  { name: '品退', col: 'idle', seed: 'e' },
  { name: '商品', col: 'idle', seed: 'f' }
]

function Column({ title, children, w = 'w-[460px]' }: { title: string; children: ReactNode; w?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', w)}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-main p-4">{children}</div>
    </div>
  )
}

const Avatar = ({ seed }: { seed: string }) => <BotAvatar emoji="🤖" seed={seed} platformId="hark" isWorking size="sm" />

function ChatNow() {
  return (
    <>
      <div className="text-[11px] text-ink-muted">顶部：1/8 · @自动化总控 思考中…</div>
      <div className="flex items-center gap-2.5">
        <Avatar seed="a" />
        <div className="inline-flex items-center gap-2.5 rounded-2xl bg-bubble px-4 py-2.5">
          <span className="text-[13px] shimmer-text">@自动化总控 正在回复…</span>
          <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-ink-secondary shadow-hairline">停止</span>
        </div>
      </div>
    </>
  )
}

function ChatPlan() {
  return (
    <>
      <div className="text-[11px] text-ink-muted">顶部：1/8 · @自动化总控 · 正在检查代码仓库。</div>
      <div className="flex items-start gap-2.5">
        <Avatar seed="a" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-[12px] font-medium text-ink">自动化总控</span>
          <div className="rounded-2xl bg-bubble px-4 py-2.5 text-[13px] leading-5 text-ink">
            好，我来查。正在拉最新代码，把售后状态下拉和抖店官方枚举、生产库实际状态逐个对照。
          </div>
          <div className="inline-flex w-fit items-center gap-2.5 rounded-2xl bg-bubble px-3.5 py-2">
            <span className="text-[12.5px] shimmer-text">正在检查代码仓库。</span>
            <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-ink-secondary shadow-hairline">停止</span>
          </div>
        </div>
      </div>
    </>
  )
}

function MembersNow() {
  return (
    <Section title="成员" count={MEMBERS.length}>
      <ul className="flex flex-col gap-1">
        {MEMBERS.map((m) => (
          <li key={m.name} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <BotAvatar emoji="🤖" seed={m.seed} platformId="hark" size="xs" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-ink">{m.name}</p>
              <p className="truncate text-[11px] text-ink-muted">Hark · 4_razz_halters@i…</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function MembersPlan() {
  const busy = MEMBERS.filter((m) => m.col === 'run').length
  return (
    <Section title={`成员 · ${busy} 位在忙`} count={MEMBERS.length}>
      <ul className="flex flex-col gap-1">
        {MEMBERS.map((m) => (
          <li key={m.name} className={cn('flex items-center gap-2.5 rounded-xl px-2 py-1.5', m.col === 'run' && 'bg-accent-50/70')}>
            <BotAvatar emoji="🤖" seed={m.seed} platformId="hark" isWorking={m.col === 'run'} size="xs" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="min-w-0 truncate text-[13px] font-medium text-ink">{m.name}</p>
                <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-medium', CHIP[m.col].cls)}>{CHIP[m.col].label}</span>
              </div>
              <p className={cn('truncate text-[11px]', m.col === 'run' ? 'shimmer-text' : 'text-ink-muted')}>
                {m.line ?? 'Hark · 账号移到悬停提示'}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function V24RoomLiveMock() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-6">
        <Column title="聊天区 · 现在"><ChatNow /></Column>
        <Column title="聊天区 · 方案：实时一行 + 已写出的内容"><ChatPlan /></Column>
      </div>
      <div className="flex gap-6">
        <Column title="右侧成员 · 现在" w="w-[300px]"><MembersNow /></Column>
        <Column title="右侧成员 · 方案：状态标签 + 在做什么" w="w-[300px]"><MembersPlan /></Column>
      </div>
    </div>
  )
}
