import { useState, type ReactNode } from 'react'
import { ChevronDown, TriangleAlert } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { Button } from '@/components/ui/Button'
import { NumberStepper, SwitchPill } from '@/components/ui/Controls'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { RoomTranscript } from '@/rooms/RoomTranscript'
import { useRooms } from '@/rooms/roomStore'

/**
 * v44：#77 群用量与预算（参考 Pi Bot v0.0.3 任务面板「这次用了多少」，docs/references/pibot.md）。
 * 左 = 群设置「编排」：调度里多两行预算（本群每天、单轮最长），默认关；调度下面新的「用量」分组。
 * 右 = 群聊：到每天上限时停下出卡，和 #69 自动来回上限的卡同一个样子。
 * 只数 BotArk 自己发出去的，存在本机，不读平台余额。
 */
const member = (botId: string, name: string): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform: 'grok' } as RoomMember)
const MEMBERS = [member('g', 'Grok'), member('d', 'Dot'), member('k', 'Kimi')]
const at = new Date(2026, 11, 9, 16, 20).getTime()
const ASK: RoomMessage = { id: 'h1', author: 'User', text: '把周报的数据部分补齐，图表也重画一下', createdAt: at }
const REPLY: RoomMessage = { id: 'd1', author: 'Dot', authorBotId: 'd', createdAt: at + 90_000,
  text: '数据部分补好了，转化率那张表换成了周环比。\n\n@Kimi 请把图表按新数据重画', handoffBotIds: [] }
const ROOM = { id: 'mock', title: '周报', members: MEMBERS, messages: [ASK, REPLY], mode: 'auto', limit: 8, brief: '' } as CollabRoom
useRooms.setState({ rooms: [ROOM] })

function Column({ title, width = 380, children }: { title: string; width?: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-secondary">{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  )
}

/** 待写：可开关的预算行。关 = 不限（默认关）。 */
function BudgetRow({ label, init, suffix, max, on: initOn }: { label: string; init: number; suffix: string; max: number; on: boolean }) {
  const [on, setOn] = useState(initOn)
  const [n, setN] = useState(init)
  return (
    <Row label={label}>
      {on && <NumberStepper value={n} onChange={setN} min={1} max={max} suffix={suffix} aria-label={label} />}
      <SwitchPill checked={on} onCheckedChange={setOn} size="sm" aria-label={label} />
    </Row>
  )
}

function Dispatch() {
  const [limit, setLimit] = useState(8)
  return (
    <Section title="调度">
      <div className="flex flex-col gap-2.5">
        <Row label="单轮上限"><NumberStepper value={limit} onChange={setLimit} min={1} max={30} suffix="轮" aria-label="单轮上限" /></Row>
        <BudgetRow label="每人每小时" init={20} suffix="条" max={200} on={false} />
        <BudgetRow label="本群每天" init={120} suffix="条" max={2000} on />
        <BudgetRow label="单轮最长" init={20} suffix="分钟" max={240} on={false} />
        <p className="text-[11px] text-ink-muted">到上限先停下问你，不会悄悄丢消息。你自己发的不算在内。</p>
      </div>
    </Section>
  )
}

const PER_MEMBER = [
  { name: 'Grok', sent: 17, wait: '38 秒', failed: 0 },
  { name: 'Dot', sent: 13, wait: '29 秒', failed: 1 },
  { name: 'Kimi', sent: 8, wait: '1 分 12 秒', failed: 1 }
]

/** 待写：「用量」分组。一行总览，点开看每位成员。 */
function Usage() {
  const [open, setOpen] = useState(true)
  return (
    <Section title="用量">
      <div className="flex flex-col gap-2 text-[12px]">
        <button type="button" onClick={() => setOpen(!open)}
          className="press flex items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left hover:bg-hover">
          <span className="text-[13px] text-ink">今天 38 条 · 平均等待 41 秒 · 失败 2</span>
          <ChevronDown className={`size-3.5 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        <div className="px-1 text-ink-muted">这一轮 12 条 · 6 分 20 秒 · 本群每天上限还剩 82 条</div>
        {open && (
          <div className="flex flex-col rounded-xl border border-line bg-surface">
            <div className="grid grid-cols-[1fr_52px_76px_40px] gap-2 border-b border-line px-3 py-1.5 text-[11px] text-ink-muted">
              <span>成员</span><span className="text-right">发出</span><span className="text-right">平均等待</span><span className="text-right">失败</span>
            </div>
            {PER_MEMBER.map((m) => (
              <div key={m.name} className="grid grid-cols-[1fr_52px_76px_40px] gap-2 px-3 py-1.5 tabular-nums">
                <span className="truncate text-ink">{m.name}</span>
                <span className="text-right text-ink-secondary">{m.sent}</span>
                <span className="text-right text-ink-secondary">{m.wait}</span>
                <span className={`text-right ${m.failed ? 'text-status-error' : 'text-ink-muted'}`}>{m.failed}</span>
              </div>
            ))}
          </div>
        )}
        <p className="px-1 text-[11px] text-ink-muted">只数 BotArk 发出去的，存在本机，保留 30 天。不读平台的额度页面。</p>
      </div>
    </Section>
  )
}

/** 待写：到预算时的卡，样子同 #69 RoomRoundCapCard。 */
function BudgetCard({ text, waiting, raiseInit, suffix }: { text: string; waiting: string; raiseInit: number; suffix: string }) {
  const [n, setN] = useState(raiseInit)
  return (
    <div role="status" className="mx-auto w-full max-w-[780px]">
      <div className="flex max-w-[520px] flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3 shadow-soft">
        <div className="flex items-start gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-attention" aria-hidden />
          <div className="min-w-0 flex-1 text-[13px] text-ink">
            {text}
            <div className="mt-0.5 text-[12px] text-ink-muted">待回复：{waiting}</div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary">放行这一次</Button>
          <div className="flex items-center gap-1.5">
            <NumberStepper value={n} onChange={setN} min={1} max={2000} suffix={suffix} aria-label="新上限" />
            <Button size="sm">调高并继续</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function V44RoomUsageBudgetMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-6">
        <Column title="群设置 · 编排 · 方案">
          <Dispatch />
          <Usage />
        </Column>
        <div className="flex flex-col gap-6">
          <Column title="群聊 · 到「本群每天」上限" width={600}>
            <RoomTranscript roomId="mock" members={MEMBERS} messages={[ASK, REPLY]} onMentionReply={() => {}} onExport={() => {}} />
            <BudgetCard text="本群今天已发出 120 条（每天上限），已停下。" waiting="@Kimi" raiseInit={160} suffix="条" />
          </Column>
          <Column title="群聊 · 到「单轮最长」时（同一张卡，只换文字）" width={600}>
            <BudgetCard text="这一轮已跑 20 分钟（单轮最长），已停下。" waiting="@Kimi" raiseInit={40} suffix="分钟" />
          </Column>
        </div>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">「放行这一次」只让等着的那位回一条；「调高并继续」改掉群设置里的数再接着跑。第二天零点「本群每天」自动清零。</p>
    </div>
  )
}
