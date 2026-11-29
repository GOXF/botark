import { openConversationTab } from '@/components/workspace/conversationDnd'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useConversationTitles } from '@/services/workspaceSync'
import type { RoomMessage } from './model'

/** GOXF:「来自项目：…」over a reply a member wrote in another of its projects, with 打开. */
export function RoomSourceLine({ message }: { message: RoomMessage }) {
  useDesktopLocale()
  const conversationId = message.sourceConversationId
  const live = useConversationTitles((s) => (conversationId ? s[conversationId] : undefined))
  if (!conversationId) return null
  const title = live || message.sourceTitle || desktopCopy('其他项目', 'another project')
  const botId = message.authorBotId
  return (
    <div className="mb-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-ink-muted">
      <span className="min-w-0 truncate" title={title}>{desktopCopy('来自项目：{0}', 'From project: {0}', [title])}</span>
      {botId && (
        <button type="button" onClick={() => openConversationTab(botId, conversationId, live || message.sourceTitle)}
          className="press shrink-0 rounded-full px-1.5 py-0.5 font-medium text-ink-secondary hover:bg-hover hover:text-ink">
          {desktopCopy('打开', 'Open')}
        </button>
      )}
    </div>
  )
}
