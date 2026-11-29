import { MarkdownText } from '@/components/chat/MarkdownText'
import { ToolChips } from '@/components/chat/MessageBubble'
import { BotAvatar } from '@/components/ui/Avatar'
import { desktopCopy } from '@/lib/desktopCopy'
import type { Bot } from '@/types'
import type { MuseToolCall } from '@adapters/types'
import type { RoomMember } from './model'
import { useRoomLive } from './roomLive'

/** GOXF v24: the answering member's reply so far and its live line, like its own chat. */
export function RoomLiveBubble(props: {
  roomId: string
  speaker: string
  member?: RoomMember
  bot?: Bot
  tools?: MuseToolCall[]
  onStop: () => void
}) {
  const { roomId, speaker, member, bot, tools, onStop } = props
  const live = useRoomLive((s) => s.live[roomId])
  const line = live?.line || desktopCopy('正在回复…', 'Replying…')
  return (
    <div className="mx-auto flex w-full max-w-[780px] items-start gap-3 animate-veil-in">
      <BotAvatar
        emoji={bot?.emoji ?? '🤖'}
        seed={bot?.id ?? member?.botId ?? speaker}
        avatar={bot?.avatar}
        avatarShape={bot?.avatarShape}
        avatarColor={bot?.avatarColor}
        platformId={member?.platform}
        isWorking
        size="sm"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="text-[12px] font-medium text-ink">{speaker}</span>
        {live?.text && (
          <div className="w-fit max-w-full break-words rounded-2xl bg-bubble px-4 py-2.5 text-[13px] leading-5 text-ink">
            <MarkdownText text={live.text} />
          </div>
        )}
        {tools && tools.length > 0 && <ToolChips tools={tools} />}
        <div className="inline-flex w-fit items-center gap-2.5 rounded-2xl bg-bubble px-3.5 py-2">
          <span className="text-[12.5px] shimmer-text">{line}</span>
          <button
            type="button"
            onClick={onStop}
            className="press rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary shadow-hairline hover:text-ink"
          >{desktopCopy('停止', 'Stop')}</button>
        </div>
      </div>
    </div>
  )
}
