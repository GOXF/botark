import { MarkdownText } from '@/components/chat/MarkdownText'
import { ToolChips } from '@/components/chat/MessageBubble'
import { BotAvatar } from '@/components/ui/Avatar'
import { desktopCopy } from '@/lib/desktopCopy'
import type { Bot } from '@/types'
import type { MuseToolCall } from '@adapters/types'
import type { RoomMember } from './model'
import { useRoomLive, type RoomLive } from './roomLive'
import { TypingPhrase } from '@/components/chat/TypingIndicator'
import { livePhrase } from './roomReading'

/** GOXF v24: a member's reply so far and its live line, like its own chat (the turn's speaker, or one writing outside it). */
export function RoomLiveBubble(props: {
  roomId: string
  speaker: string
  member?: RoomMember
  bot?: Bot
  tools?: MuseToolCall[]
  /** Stops the room's turn; absent for a member writing outside the turn. */
  onStop?: () => void
  /** A member writing outside the turn: its own text and line instead of the turn's. */
  live?: RoomLive
}) {
  const { roomId, speaker, member, bot, tools, onStop } = props
  const turnLive = useRoomLive((s) => s.live[roomId])
  const live = props.live ?? turnLive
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
        <div role="status" aria-label={desktopCopy('{0} 正在回复', '{0} is replying', [speaker])}
          className="inline-flex h-9 w-fit items-center gap-2.5 rounded-2xl bg-bubble px-3.5">
          <TypingPhrase phrase={livePhrase(live)} />
          {onStop && <button
            type="button"
            onClick={onStop}
            className="press rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-secondary shadow-hairline hover:text-ink"
          >{desktopCopy('停止', 'Stop')}</button>}
        </div>
      </div>
    </div>
  )
}
