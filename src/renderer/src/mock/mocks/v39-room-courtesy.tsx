import type { ReactNode } from 'react'
import { MessageCircle } from 'lucide-react'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { RoomTranscript } from '@/rooms/RoomTranscript'
import { useRooms } from '@/rooms/roomStore'

/**
 * v39：成员只回客套话（方案 #98，Tigerose / Orca「禁止客套回信」）。
 * 左 = 现在：「收到，谢谢」照常是一个气泡，进其他成员的上下文，接力里还占一棒。
 * 右 = 方案：折成一行灰字，不派人、不进上下文、不计接力和 #69 次数；鼠标悬停说明原因。
 * 上下的消息都是真实 RoomTranscript；中间那行是待写的新组件（照 #71 RoomMemoryQueryLine 的样式）。
 */
const member = (botId: string, name: string, platform: string): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform } as RoomMember)
const MEMBERS = [member('g', 'Grok', 'grok'), member('d', 'Dot', 'grok'), member('k', 'Kimi', 'grok')]
const at = new Date(2026, 11, 7, 10, 20).getTime()
const ASK: RoomMessage = { id: 'h1', author: 'User', text: '接力：@Grok 先写三段周报，后面的人依次补充和审阅', createdAt: at }
const DRAFT: RoomMessage = { id: 'g1', author: 'Grok', authorBotId: 'g', createdAt: at + 60_000,
  text: '初稿：\n1. 本周完成登录重构，崩溃率降到 0.3%。\n2. 安卓端长按菜单进入测试。\n3. 下周重点是群聊交接。\n\n@Dot 请补充数据部分' }
const THANKS: RoomMessage = { id: 'd1', author: 'Dot', authorBotId: 'd', createdAt: at + 90_000, text: '收到，谢谢 @Grok 👍' }
const REVIEW: RoomMessage = { id: 'k1', author: 'Kimi', authorBotId: 'k', createdAt: at + 150_000,
  text: '第 1 条建议补上重构前的崩溃率作对比；第 3 条写清楚交给谁。其余没问题。' }
useRooms.setState({ rooms: [{ id: 'mock', title: '周报', members: MEMBERS, messages: [ASK, DRAFT, THANKS, REVIEW], mode: 'auto', limit: 8, brief: '' } as CollabRoom] })

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[600px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

const T = (messages: RoomMessage[]) => (
  <RoomTranscript roomId="mock" members={MEMBERS} messages={messages} onMentionReply={() => {}} onExport={() => {}} />
)

/** 待写的新组件：客套回复折成一行。 */
function CourtesyLine({ message }: { message: RoomMessage }) {
  return (
    <div className="mx-auto w-full max-w-[780px] pl-11">
      <div
        title="只有客套话：没有派人，也不进其他成员的上下文"
        className="flex max-w-full items-center gap-1.5 px-1 py-0.5 text-[12px] text-ink-muted"
      >
        <MessageCircle className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{message.author} 回了：{message.text}</span>
        <span className="shrink-0">· 没有派人</span>
      </div>
    </div>
  )
}

export function V39RoomCourtesyMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="群聊 · 现在">{T([ASK, DRAFT, THANKS, REVIEW])}</Column>
        <Column title="群聊 · 方案：客套话折成一行灰字">
          {T([ASK, DRAFT])}
          <CourtesyLine message={THANKS} />
          {/* 第二段只为把新行插在中间，隐藏它自己补出的日期分隔 */}
          <div className="[&_[role=separator]]:hidden">{T([REVIEW])}</div>
        </Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">右边中间那行：鼠标悬停显示「只有客套话：没有派人，也不进其他成员的上下文」。「收到，以下是三点意见」这类后面有内容的回复照常是气泡。</p>
    </div>
  )
}
