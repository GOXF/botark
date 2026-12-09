import type { ReactNode } from 'react'
import { OptionChips } from '@/components/chat/MessageBubble'
import { ApprovalResults, PhoneViewingHint, PhoneViewingTag } from '@/components/chat/PhoneSyncNotes'
import { approvalKey, optionKey } from '@shared/mobileSyncSessions'
import { usePhoneSync } from '@/services/mobileSyncSessions'
import type { ChatOptionWidget } from '@/types'

/** #94 after 「开工」: the shipped desktop pieces (PhoneSyncNotes + OptionChips) with fake phone state. */
const AT = new Date(2026, 11, 6, 20, 52).getTime()
usePhoneSync.setState({
  viewing: [{ botId: 'mock', sessionId: 's2' }],
  interactions: {
    [optionKey('mock', 'm1', 'w1')]: { answer: 'G3 · 09:00 出发', by: 'phone', at: AT },
    [approvalKey('acc', 'ap1')]: { answer: 'allow_once', by: 'phone', at: Date.now() - 3 * 60_000, label: '访问 github.com' }
  }
})

function Frame({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="flex w-[520px] flex-col gap-2">
      <p className="font-mono text-[11px] text-ink-muted">{caption}</p>
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

const PICKED: ChatOptionWidget = {
  kind: 'option', widgetId: 'w1', buttonStyle: 'dotted_lines', baseVersion: 1,
  options: ['G1 · 07:00 出发', 'G3 · 09:00 出发', 'G7 · 11:00 出发'], selectedText: 'G3 · 09:00 出发'
}

export function P94RDesktopMock() {
  return (
    <div className="flex flex-col gap-6">
      <Frame caption="#94 真组件 · 会话列表：PhoneViewingHint + PhoneViewingTag">
        <div className="w-full"><PhoneViewingHint botId="mock" activeSessionId="s1" /></div>
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink"><span>安卓第三批的接口设计</span><PhoneViewingTag botId="mock" sessionId="s2" /></p>
      </Frame>
      <Frame caption="#94 真组件 · OptionChips（胶囊不变）+ 「在手机上选的 · HH:MM」">
        <OptionChips message={{ botId: 'mock', id: 'm1' }} widget={PICKED} />
      </Frame>
      <Frame caption="#94 真组件 · ApprovalResults：手机答过的确认卡收起成一行并写来源">
        <div className="w-full"><ApprovalResults accountId="acc" hideIds={[]} /></div>
      </Frame>
    </div>
  )
}
