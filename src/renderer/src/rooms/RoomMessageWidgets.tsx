import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { memo, useMemo, useState } from 'react'
import { createId } from '@shared/id'
import { OptionChips, RichWidgets } from '@/components/chat/MessageBubble'
import { NativeDocumentDialog, type NativeDocumentTarget } from '@/components/chat/NativeDocumentDialog'
import { WidgetActionsContext, type WidgetActions } from '@/components/chat/widgetActions'
import type { RoomMember, RoomMessage } from './model'
import { submitBrief, useRooms } from './roomStore'
import { hasWidgets, widgetReplyText, withFormSubmitted, withOptionChosen } from './replyWidgets'

function updateMessage(roomId: string, messageId: string, fn: (m: RoomMessage) => RoomMessage) {
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => (r.id !== roomId ? r : { ...r, messages: r.messages.map((m) => (m.id === messageId ? fn(m) : m)) }))
  }))
}

function postNotice(roomId: string, text: string) {
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => (r.id !== roomId ? r : {
      ...r,
      messages: [...r.messages, { id: createId('notice'), author: 'System', text, notice: true, createdAt: Date.now() }]
    }))
  }))
}

/**
 * GOXF: a member's option chips and rich cards in the group chat, drawn by the one-to-one
 * MessageBubble pieces. Every answer goes back to that member as an @ message in the group,
 * the same as typing it; a Grok form is submitted to the member's own session.
 */
export const RoomMessageWidgets = memo(function RoomMessageWidgets({
  roomId,
  message,
  member
}: {
  roomId: string
  message: RoomMessage
  /** The member that posted it; gone when they left the group (the cards then only show). */
  member?: RoomMember
}) {
  useDesktopLocale()
  const [doc, setDoc] = useState<NativeDocumentTarget | null>(null)
  const actions = useMemo<WidgetActions>(() => {
    const send = (text: string) => {
      if (!member) return
      const body = widgetReplyText(member, text)
      if (body) void submitBrief(roomId, body, { followUp: true })
    }
    return {
      send,
      pickOption: (widgetId, text) => {
        if (!member) return
        updateMessage(roomId, message.id, (m) => withOptionChosen(m, widgetId, text))
        send(text)
      },
      grokSession: member ? { agentId: member.agentId, sessionId: member.sessionId } : {},
      onFormSubmitted: (widgetId) => {
        updateMessage(roomId, message.id, (m) => withFormSubmitted(m, widgetId))
        if (member) postNotice(roomId, desktopCopy(
          '已向 @{0} 提交表单。它接下来的回复不会自动进群，需要时 @{0} 让它继续。',
          'Form sent to @{0}. Its next reply won’t show up here by itself; @{0} to carry on.',
          [member.name]
        ))
      },
      noWebSessionHint: desktopCopy(
        '群聊里没有该成员的一对一网页视图，请用右侧按钮在独立窗口打开',
        'There is no one-to-one web view in a group chat; use the button on the right to open a separate window'
      )
    }
  }, [roomId, message.id, member])

  if (!hasWidgets(message)) return null
  const botId = member?.botId ?? message.authorBotId ?? ''
  const accountId = member?.accountId ?? ''
  const options = message.widgets?.filter((w) => w.kind === 'option') ?? []

  return (
    <WidgetActionsContext.Provider value={actions}>
      <fieldset disabled={!member} className="mt-1.5 min-w-0 border-0 p-0" data-room-widgets={message.id}>
        {message.richWidgets && message.richWidgets.length > 0 && (
          <RichWidgets widgets={message.richWidgets} botId={botId} accountId={accountId} messageId={message.id} onOpenDoc={setDoc} />
        )}
        {options.map((w) => (
          <OptionChips key={w.widgetId || w.options.join('|')} message={{ botId, id: message.id }} widget={w} />
        ))}
        {!member && (
          <p className="mt-1 text-[11px] text-ink-muted">
            {desktopCopy('该成员已不在群里，这些卡片只能查看', 'This member has left the group; these cards are view-only')}
          </p>
        )}
      </fieldset>
      <NativeDocumentDialog target={doc} onClose={() => setDoc(null)} />
    </WidgetActionsContext.Provider>
  )
})
