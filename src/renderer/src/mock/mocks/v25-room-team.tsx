import type { ReactNode } from 'react'
import { BotAvatar } from '@/components/ui/Avatar'
import { Section } from '@/components/info/Section'
import { cn } from '@/lib/cn'

/**
 * v25：成员在自己的会话里干活时，群聊也看得见。
 * 上 = 中间聊天区底部（现在 / 方案）：新增「成员动态」条，和左侧会话列表同一行字。
 * 下 = 右侧成员（现在 / 方案）：标签挪到第二行，名字不再被挤；不显示项目编号。
 */
type Col = 'run' | 'wait' | 'done' | 'idle'
const CHIP: Record<Col, { label: string; cls: string }> = {
  run: { label: '进行中', cls: 'bg-status-busy/15 text-status-busy-ink' },
  wait: { label: '等你处理', cls: 'bg-status-attention/15 text-status-attention-ink' },
  done: { label: '刚完成', cls: 'bg-status-online/15 text-status-online-ink' },
  idle: { label: '空闲', cls: 'bg-hover text-ink-muted' }
}
const MEMBERS: Array<{ name: string; col: Col; line?: string; seed: string }> = [
  { name: '多店铺总控', col: 'run', line: '等待任务完成…', seed: 'a' },
  { name: '多店铺 · 千问自动接待', col: 'idle', seed: 'b' },
  { name: '多店铺 · 示例店', col: 'wait', line: '需要你：确认登录验证码', seed: 'c' },
  { name: '多店铺 · 开发', col: 'run', line: '正在跑测试与构建。', seed: 'd' }
]
const Chip = ({ col }: { col: Col }) => (
  <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[10.5px] font-medium', CHIP[col].cls)}>{CHIP[col].label}</span>
)

function Column({ title, children, w = 'w-[560px]' }: { title: string; children: ReactNode; w?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', w)}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-main p-4">{children}</div>
    </div>
  )
}

function Composer() {
  return <div className="rounded-full border border-line px-4 py-2.5 text-[12.5px] text-ink-muted">发消息，或输入 @ 点名接力…</div>
}

function BottomNow() {
  return (
    <>
      <div className="text-[11px] text-ink-muted">管理员已派单，成员都在自己的会话里干活 → 群里什么都看不到</div>
      <div className="h-16" />
      <Composer />
    </>
  )
}

function BottomPlan() {
  const active = MEMBERS.filter((m) => m.col !== 'idle')
  return (
    <>
      <div className="h-4" />
      <div className="rounded-2xl border border-line bg-surface px-3 py-2 shadow-hairline">
        <div className="mb-1 flex items-center justify-between text-[11.5px] text-ink-secondary">
          <span className="font-medium">成员动态 · 2 位在忙 · 1 位等你</span>
          <span className="text-ink-muted">收起</span>
        </div>
        <ul className="flex flex-col">
          {active.map((m) => (
            <li key={m.name} className="flex items-center gap-2 py-1">
              <BotAvatar emoji="🤖" seed={m.seed} platformId="hark" isWorking={m.col === 'run'} size="xs" />
              <span className="shrink-0 text-[12.5px] font-medium text-ink">{m.name}</span>
              <Chip col={m.col} />
              <span className={cn('min-w-0 flex-1 truncate text-[12px]', m.col === 'run' ? 'shimmer-text' : 'text-ink-secondary')}>{m.line}</span>
              <span className="shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] text-ink-secondary">{m.col === 'wait' ? '去处理' : '打开'}</span>
            </li>
          ))}
        </ul>
      </div>
      <Composer />
    </>
  )
}

function MembersNow() {
  return (
    <Section title="成员 · 2 位在忙" count={MEMBERS.length}>
      <ul className="flex flex-col gap-1">
        {MEMBERS.map((m, i) => (
          <li key={m.name} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <BotAvatar emoji="🤖" seed={m.seed} platformId="hark" size="xs" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="min-w-0 truncate text-[13px] font-medium text-ink">{m.name}</p>
                <Chip col={m.col} />
              </div>
              <p className="truncate text-[11px] text-ink-muted">{i === 3 ? '正在做：37507396-2ae…' : m.line ?? 'Hark · 示例账号'}</p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function MembersPlan() {
  return (
    <Section title="成员 · 2 位在忙" count={MEMBERS.length}>
      <ul className="flex flex-col gap-1">
        {MEMBERS.map((m) => (
          <li key={m.name} className={cn('flex items-start gap-2.5 rounded-xl px-2 py-1.5', m.col === 'run' && 'bg-accent-50/70')}>
            <BotAvatar emoji="🤖" seed={m.seed} platformId="hark" isWorking={m.col === 'run'} size="xs" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink" title={m.name}>{m.name}</p>
              <div className="flex min-w-0 items-center gap-1.5">
                <Chip col={m.col} />
                <span className={cn('min-w-0 truncate text-[11px]', m.col === 'run' ? 'shimmer-text' : 'text-ink-muted')}>
                  {m.line ?? 'Hark'}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function V25RoomTeamMock() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-6">
        <Column title="聊天区底部 · 现在"><BottomNow /></Column>
        <Column title="聊天区底部 · 方案：成员动态条"><BottomPlan /></Column>
      </div>
      <div className="flex gap-6">
        <Column title="右侧成员 · 现在" w="w-[300px]"><MembersNow /></Column>
        <Column title="右侧成员 · 方案：标签挪到第二行，不显示编号" w="w-[300px]"><MembersPlan /></Column>
      </div>
    </div>
  )
}
