import type { ReactNode } from 'react'
import { Section } from '@/components/info/Section'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { RoomLiveBubble } from '@/rooms/RoomLiveBubble'
import { RoomTranscript } from '@/rooms/RoomTranscript'
import { RoomWorkflowSetting } from '@/rooms/RoomWorkflowSetting'

/** v32 真实组件：群设置的协作方式（含群管理员灰掉）、带阶段标签的 RoomTranscript、并行时每人一个实时气泡。 */
const member = (botId: string, name: string): RoomMember => ({ botId, name, accountId: `acc-${botId}`, platform: 'meta-muse' } as RoomMember)
const MEMBERS = [member('a', '码农'), member('b', '文案'), member('c', '主编'), member('d', '调研')]
const room = (patch: Partial<CollabRoom>): CollabRoom =>
  ({ id: 'mock', title: '发布说明', members: MEMBERS, messages: [], mode: 'auto', limit: 8, brief: '', ...patch } as CollabRoom)
const at = new Date(2026, 11, 3, 11, 20).getTime()
const reply = (id: string, author: string, botId: string, text: string, stage: RoomMessage['stage']): RoomMessage =>
  ({ id, author, authorBotId: botId, text, stage, createdAt: at })
const MESSAGES: RoomMessage[] = [
  { id: 'h1', author: 'User', text: '写一份 v0.19 的发布说明', createdAt: at },
  reply('p1', '文案', 'b', 'v0.19 主要更新：群聊支持并行、评审、接力三种协作方式……', { kind: 'draft', index: 1 }),
  reply('p2', '码农', 'a', '1. 漏了「同账号仍串行」；2. 接力的跳数上限要写清楚。',
    { kind: 'review', index: 2, note: '前稿 1,840 字，已作为附件 review-stage-1.md 发给 @码农' }),
  reply('p3', '主编', 'c', '（定稿）v0.19 发布说明：……已采纳 @码农 的两条意见。', { kind: 'final', index: 3 }),
  { id: 'h2', author: 'User', text: '@调研 查一下竞品定价，需要的话接给别人', createdAt: at },
  reply('p4', '调研', 'd', '三家定价已拉齐。@码农 请算一下价差。', { kind: 'relay', index: 0 }),
  reply('p5', '码农', 'a', '价差 12%–30%，表格见上。', { kind: 'relay', index: 1, note: '收到 @调研 回复的前 600 字' })
]

function Col({ title, children, w = 'w-[300px]' }: { title: string; children: ReactNode; w?: string }) {
  return (
    <div className={`flex ${w} flex-col gap-2`}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      {children}
    </div>
  )
}

export function V32RoomWorkflowRealMock() {
  return (
    <div className="flex gap-6">
      <Col title="群设置 · 接力 / 有群管理员">
        {[room({ workflow: 'relay', relayHops: 2 }), room({ workflow: 'parallel', coordinatorId: 'a' })].map((r, i) => (
          <div key={i} className="rounded-2xl border border-line bg-main py-2">
            <Section title="调度" pinned>
              <div className="flex flex-col gap-2.5 text-[12px]"><RoomWorkflowSetting room={r} /></div>
            </Section>
          </div>
        ))}
      </Col>
      <Col title="消息流 · 阶段标签（RoomTranscript）" w="w-[560px]">
        <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">
          <RoomTranscript roomId="mock" members={MEMBERS} messages={MESSAGES} finalId="p3" onMentionReply={() => {}} onExport={() => {}} />
        </div>
      </Col>
      <Col title="并行 · 每人一个实时气泡" w="w-[420px]">
        <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">
          <RoomLiveBubble roomId="mock" speaker="码农" member={MEMBERS[0]} live={{ text: '可行，先上并行模式，理由是……' }} />
          <RoomLiveBubble roomId="mock" speaker="主编" member={MEMBERS[2]} live={{ line: '正在检查代码仓库。' }} onStop={() => {}} />
        </div>
      </Col>
    </div>
  )
}
