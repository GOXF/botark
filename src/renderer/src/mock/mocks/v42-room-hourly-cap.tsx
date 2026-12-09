import { useState, type ReactNode } from 'react'
import { Hourglass } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { NumberStepper, SwitchPill } from '@/components/ui/Controls'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { RoomTranscript } from '@/rooms/RoomTranscript'
import { useRooms } from '@/rooms/roomStore'

/**
 * v42：每位成员每小时最多 N 条（文章第 7 条「预算闸门」，保护网页订阅额度）。
 * 左 = 现在：群设置「调度」里只有单轮上限。
 * 右 = 方案：下面多一行「每人每小时」开关 + 条数（真 SwitchPill / NumberStepper）。
 * 下 = 群聊：成员到上限时，交给他的 @ 先不送，留一行灰字写几点恢复（待写的新组件）。
 */
const member = (botId: string, name: string): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform: 'grok' } as RoomMember)
const MEMBERS = [member('g', 'Grok'), member('d', 'Dot'), member('k', 'Kimi')]
const at = new Date(2026, 11, 7, 15, 2).getTime()
const ASK: RoomMessage = { id: 'h1', author: 'User', text: '把上线检查清单再过一遍', createdAt: at }
const DRAFT: RoomMessage = { id: 'g1', author: 'Grok', authorBotId: 'g', createdAt: at + 60_000,
  text: '已补上回滚步骤和告警阈值。\n\n@Kimi 请再看一眼灰度比例', handoffBotIds: [] }
const ROOM = { id: 'mock', title: '上线', members: MEMBERS, messages: [ASK, DRAFT], mode: 'auto', limit: 8, brief: '' } as CollabRoom
useRooms.setState({ rooms: [ROOM] })

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[380px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function LimitRow() {
  const [limit, setLimit] = useState(8)
  return (
    <div className="flex items-center justify-between">
      <span className="text-[12px] text-ink-secondary">单轮上限</span>
      <NumberStepper value={limit} onChange={setLimit} min={1} max={30} suffix="轮" aria-label="单轮上限" />
    </div>
  )
}

/** 待写：每人每小时上限。关掉 = 不限（默认关）。 */
function HourlyRow() {
  const [on, setOn] = useState(true)
  const [n, setN] = useState(20)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-ink-secondary">每人每小时</span>
        <div className="flex items-center gap-2">
          {on && <NumberStepper value={n} onChange={setN} min={1} max={200} suffix="条" aria-label="每人每小时最多" />}
          <SwitchPill checked={on} onCheckedChange={setOn} size="sm" aria-label="每人每小时上限" />
        </div>
      </div>
      <p className="text-[11px] text-ink-muted">到上限的成员先不叫，过了一小时自动恢复。你自己 @ 不受限。</p>
    </div>
  )
}

/** 待写：成员到每小时上限时的灰字。 */
function CappedLine({ name, used, until }: { name: string; used: number; until: string }) {
  return (
    <div className="mx-auto w-full max-w-[780px] pl-11">
      <div title="可在群设置「调度 · 每人每小时」里改" className="flex items-center gap-1.5 px-1 py-0.5 text-[12px] text-ink-muted">
        <Hourglass className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">@{name} 这一小时已回 {used} 条（上限），没有转交</span>
        <span className="shrink-0">· {until} 后恢复</span>
      </div>
    </div>
  )
}

export function V42RoomHourlyCapMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="群设置 · 现在"><Section title="调度"><LimitRow /></Section></Column>
        <Column title="群设置 · 方案：多一行「每人每小时」">
          <Section title="调度"><div className="flex flex-col gap-2.5"><LimitRow /><HourlyRow /></div></Section>
        </Column>
      </div>
      <div className="flex w-[784px] flex-col gap-2">
        <div className="px-1 text-[13px] font-semibold text-ink">群聊 · 方案：到上限的成员先不叫</div>
        <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">
          <RoomTranscript roomId="mock" members={MEMBERS} messages={[ASK, DRAFT]} onMentionReply={() => {}} onExport={() => {}} />
          <CappedLine name="Kimi" used={20} until="15:41" />
        </div>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">按最近 60 分钟数，只数成员自己发出的回复。默认关闭；开着时总控座位也照样计数，到上限照常换备用。</p>
    </div>
  )
}
