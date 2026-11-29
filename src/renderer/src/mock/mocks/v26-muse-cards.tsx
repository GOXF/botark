import { RichWidgets } from '@/components/chat/MessageBubble'
import type { ChatRichWidget } from '@/types'

/** v26: Muse presentation kinds shown as info cards (protocol catalog 2026-11-29); fake data only. */
const WIDGETS: ChatRichWidget[] = [
  { kind: 'info_card', widgetId: 'w1', sourceKind: 'external_link', title: 'https://example.com/signup', url: 'https://example.com/signup', buttonLabel: '打开' },
  { kind: 'info_card', widgetId: 'w2', sourceKind: 'navigation', title: '注册第 6 次重试（11 点）', subtitle: '预定任务 · 今天 11:00',
    body: '11 点准时重新注册，能自己走的步骤先走，需要你过验证、填密码时再叫你。', buttonLabel: '查看预定任务' },
  { kind: 'info_card', widgetId: 'w3', sourceKind: 'avatar_share', title: '我的头像', subtitle: '卡通头像，仅在本聊查看', buttonLabel: '分享头像' },
  { kind: 'info_card', widgetId: 'w4', sourceKind: 'internal_link_action_card', title: '安全存储', subtitle: '登录 example.com', url: 'https://example.com/connect', buttonLabel: '打开' }
]

export function V26MuseCardsMock() {
  return (
    <div className="min-h-screen bg-canvas p-6">
      <RichWidgets widgets={WIDGETS} botId="b1" accountId="a1" messageId="m1" onOpenDoc={() => undefined} />
    </div>
  )
}
