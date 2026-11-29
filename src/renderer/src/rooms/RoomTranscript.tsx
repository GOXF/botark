import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { Fragment, memo, useState } from 'react'
import {
  ArrowRight,
  Check,
  Copy,
  Maximize2,
  AlertCircle,
  Quote,
  RotateCw,
  Undo2,
  CheckCheck
} from 'lucide-react'
import { MarkdownText } from '@/components/chat/MarkdownText'
import { ToolChips } from '@/components/chat/MessageBubble'
import { MediaParts } from '@/components/chat/MediaPreview'
import { formatClock } from '@/lib/format'
import {
  ArkConsensusSealSvg,
  ArkExportDocSvg,
  ArkHandoffCurveSvg,
  ArkMentionLoopSvg,
  ArkSlackWeaveSvg
} from '@/components/ui/ArkGlyphs'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import {
  isHumanRoomMessage,
  stripFinalPrefix,
  type CollabRoom,
  type RoomMember,
  type RoomMessage
} from './model'
import {
  NO_REPLY_ERROR,
  recallRoomMessage,
  resendRoomMessage,
  submitBrief,
  useRooms
} from './roomStore'
import { HandoffMessage, HandoffPicker } from './HandoffViews'
import { HighlightMentions, ReferenceList, RoomPictures, ToolExecutionCard } from './RoomMessageParts'
import { articleTarget, RoomReplyBody } from './RoomReplyBody'
import { useOpenRoomDocument } from './RoomReadingPane'
import { RoomDayDivider } from './RoomScrollControls'
import { dayBreaks } from './roomReading'

export { onlyPictures, ReferenceList, saveImage, type ImagePreview } from './RoomMessageParts'


/** Re-run the requirement this final answered (keeps a handed-over quote intact). */
function regenerate(room: CollabRoom, final: RoomMessage) {
  const idx = room.messages.indexOf(final)
  const ask = room.messages.slice(0, idx).findLast(isHumanRoomMessage)
  if (!ask) return
  void submitBrief(room.id, ask.text, { author: ask.author, references: ask.references ?? [], handoff: ask.handoff })
}

/** Actions under a final: re-run it or hand it to another group. Reads the room itself so rows stay memoized. */
function FinalActions({ roomId, message, copied, onCopy }: {
  roomId: string
  message: RoomMessage
  copied: boolean
  onCopy: () => void
}) {
  const room = useRooms((s) => s.rooms.find((r) => r.id === roomId))
  const speaking = useRooms((s) => Boolean(s.speakers[roomId]))
  const [handingOff, setHandingOff] = useState(false)
  if (!room) return null
  return (
    <div className="relative mt-1.5 flex items-center gap-1.5">
      <Button size="sm" onClick={onCopy}>{copied ? '已复制' : '复制'}</Button>
      <Button size="sm" disabled={speaking} onClick={() => regenerate(room, message)}>重新生成</Button>
      <Button size="sm" variant="primary" aria-expanded={handingOff} onClick={() => setHandingOff((v) => !v)}>
        <ArrowRight aria-hidden /> 交给其他群组
      </Button>
      {handingOff && <HandoffPicker room={room} message={message} onClose={() => setHandingOff(false)} />}
    </div>
  )
}

/** GOXF 引用: the message goes into the composer as quoted material. */
function quoteRoomMessage(roomId: string, message: RoomMessage) {
  const text = stripFinalPrefix(message.text).trim() || (message.media ?? []).map((part) => part.name ?? part.path).join('\n')
  const excerpt = text.replace(/\s+/g, ' ').slice(0, 40)
  window.dispatchEvent(new CustomEvent('botark:room-append-draft', {
    detail: { roomId, reference: { label: `引用 ${message.author}：${excerpt}${text.length > 40 ? '…' : ''}`, text } }
  }))
}

const metaButton = 'press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] text-ink-muted hover:bg-hover hover:text-ink'

const RoomMessageRow = memo(function RoomMessageRow({
  roomId,
  members,
  message,
  finalDeliverable,
  recallable,
  onMentionReply,
  onExport
}: {
  roomId: string
  members: RoomMember[]
  message: RoomMessage
  finalDeliverable: boolean
  /** The newest human message: it can still be taken back. */
  recallable: boolean
  onMentionReply: (memberName: string) => void
  onExport: (messageId: string) => void
}) {
  useDesktopLocale()
  const member = members.find((m) => message.authorBotId ? m.botId === message.authorBotId : m.name === message.author)
  const authorBotId = message.authorBotId ?? member?.botId
  const bot = useBotStore((s) => authorBotId ? s.bots.find((b) => b.id === authorBotId) : undefined)
  const [copied, setCopied] = useState(false)
  const openDoc = useOpenRoomDocument(roomId, member, bot)

  if (message.notice) {
    return <p className="mx-auto text-xs text-ink-muted">{desktopNotice(message.text)}</p>
  }
  if (!message.authorBotId && message.author === 'Tool') {
    return <ToolExecutionCard message={message} />
  }

  if (message.handoff) return <HandoffMessage message={message} />

  if (isHumanRoomMessage(message)) {
    const fromSlack = message.author.startsWith('Slack ')
    return (
      <div className="mx-auto flex w-full max-w-[780px] flex-col items-end gap-1 animate-veil-in">
        {fromSlack && (
          <span className="inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">
            <ArkSlackWeaveSvg className="size-3" /> {message.author.replace(/^Slack\s+/, '')}
          </span>
        )}
        <div className="max-w-[76%] rounded-[20px] bg-bubble-user px-4 py-2.5 text-[14px] leading-[22px] whitespace-pre-wrap break-words text-main">
          <HighlightMentions text={message.text} members={members} invert />
        </div>
        {message.attachments && message.attachments.length > 0 && (
          <RoomPictures files={message.attachments} />
        )}
        {message.references && message.references.length > 0 && (
          <div className="max-w-[76%]">
            <ReferenceList references={message.references} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-1 px-1">
          {message.createdAt && <span className="px-1 text-[11.5px] text-ink-muted tabular-nums">{formatClock(message.createdAt)}</span>}
          <button type="button" onClick={() => quoteRoomMessage(roomId, message)} className={metaButton}>
            <Quote className="size-3" aria-hidden /> 引用
          </button>
          {recallable && !fromSlack && (
            <button
              type="button"
              title="停掉这一轮，原文回到输入框"
              onClick={() => {
                const taken = recallRoomMessage(roomId, message.id)
                if (taken) window.dispatchEvent(new CustomEvent('botark:room-restore-draft', { detail: { roomId, message: taken } }))
              }}
              className={metaButton}
            >
              <Undo2 className="size-3" aria-hidden /> 撤回
            </button>
          )}
          {message.failures?.map((raw) => {
            const f = { ...raw, delivered: raw.delivered ?? (raw.error === NO_REPLY_ERROR || /送达|已收到/.test(raw.error)) }
            // GOXF: say plainly whether it got there; a delivered message never reads as undelivered.
            const state = f.delivered ? (f.error === NO_REPLY_ERROR ? NO_REPLY_ERROR : `已送达，但没有回复（${f.error}）`) : `未送达：${f.error}`
            return (
              <span
                key={f.botId}
                title={f.error}
                className={cn(
                  'inline-flex items-center gap-1.5 px-1 text-[11.5px]',
                  f.delivered ? 'text-ink-muted' : 'text-status-attention-ink'
                )}
              >
                {f.delivered ? <CheckCheck className="size-3" aria-hidden /> : <AlertCircle className="size-3" aria-hidden />}
                {message.failures!.length > 1 ? `@${f.name}：${state}` : state}
              </span>
            )
          })}
          {Boolean(message.failures?.length) && (
            <button
              type="button"
              title="把这条消息再发一次"
              onClick={() => resendRoomMessage(roomId, message.id)}
              className="inline-flex items-center gap-1 rounded-full px-1 text-[11.5px] font-medium text-status-attention-ink underline-offset-2 hover:underline"
            >
              <RotateCw className="size-3" aria-hidden /> 再发一次
            </button>
          )}
        </div>
      </div>
    )
  }

  const cleanText = finalDeliverable ? stripFinalPrefix(message.text) : message.text
  const handoffs = message.handoffBotIds?.flatMap((id) => {
    const target = members.find((m) => m.botId === id)
    return target ? [target.name] : []
  })

  const copyBody = () => {
    void navigator.clipboard.writeText(cleanText)
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  if (finalDeliverable) {
    return (
      <article className="mx-auto w-full max-w-[780px] animate-step-in">
        <div className="overflow-hidden rounded-2xl border border-status-online/30 bg-status-online/[0.035] shadow-soft">
          <div className="flex items-center justify-between gap-2 border-b border-status-online/15 px-4 py-2">
            <div className="flex min-w-0 items-center gap-2 text-[12.5px]">
              <ArkConsensusSealSvg className="size-4 text-status-online" />
              <span className="font-semibold text-status-online-ink">{desktopCopy("共识定稿", "Final answer")}</span>
              <span className="truncate text-ink-muted">· {message.author}</span>
            </div>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => openDoc(articleTarget(cleanText))}
                title={desktopCopy("右侧阅读", "Read in side panel")}
                className="press-icon grid size-7 place-items-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink"
              >
                <Maximize2 className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={copyBody}
                title={desktopCopy("复制定稿", "Copy final answer")}
                className="press-icon grid size-7 place-items-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink"
              >
                {copied ? (
                  <Check className="size-3.5 text-status-online" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onExport(message.id)}
                title={desktopCopy("导出 Markdown", "Export Markdown")}
                className="press-icon grid size-7 place-items-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink"
              >
                <ArkExportDocSvg className="size-3.5" />
              </button>
            </div>
          </div>
          <div className="px-5 py-4 text-[14px] leading-[23px] text-ink">
            <MarkdownText text={cleanText} />
          </div>
        </div>
        <FinalActions roomId={roomId} message={message} copied={copied} onCopy={copyBody} />
      </article>
    )
  }

  return (
    <article className="group mx-auto flex w-full max-w-[780px] items-start gap-3 animate-veil-in">
      <div className="pt-0.5">
        <BotAvatar
          emoji={bot?.emoji ?? '🤖'}
          seed={bot?.id ?? member?.botId ?? message.author}
          avatar={bot?.avatar}
          avatarShape={bot?.avatarShape}
          avatarColor={bot?.avatarColor}
          platformId={member?.platform}
          size="sm"
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-center gap-2 text-[12.5px]">
          <span className="font-semibold tracking-tight text-ink">{message.author}</span>
          {message.createdAt && <span className="text-[11px] text-ink-muted tabular-nums">{formatClock(message.createdAt)}</span>}
          {Boolean(handoffs?.length) && (
            <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-muted">
              <ArkHandoffCurveSvg className="size-3 text-accent-600" />
              {handoffs?.join(' · ')}
            </span>
          )}
        </div>

        {message.tools && message.tools.length > 0 && <ToolChips tools={message.tools} />}
        {cleanText && <RoomReplyBody text={cleanText} onOpenDoc={openDoc} />}
        {message.media && message.media.length > 0 && (
          <div className="mt-1.5">
            <MediaParts parts={message.media} accountId={member?.accountId}
              onOpenDoc={(target) => openDoc(target)} />
          </div>
        )}

        <div className="mt-1 flex items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {cleanText && (
            <button
              type="button"
              onClick={copyBody}
              className="press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] text-ink-muted hover:bg-hover hover:text-ink"
            >
              {copied ? <Check className="size-3 text-status-online" /> : <Copy className="size-3" />}
              {copied ? desktopCopy("已复制", "Copied") : desktopCopy("复制", "Copy")}
            </button>
          )}
          <button type="button" onClick={() => quoteRoomMessage(roomId, message)} className={metaButton}>
            <Quote className="size-3" aria-hidden /> 引用
          </button>
          <button
            type="button"
            onClick={() => onMentionReply(member?.name ?? message.author)}
            className="press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] text-ink-muted hover:bg-hover hover:text-ink"
          >
            <ArkMentionLoopSvg className="size-3" />{desktopCopy("追问", "Follow up")}</button>
        </div>
      </div>
    </article>
  )
})

export const RoomTranscript = memo(function RoomTranscript({
  roomId, members, messages, finalId, onMentionReply, onExport
}: {
  roomId: string
  members: RoomMember[]
  messages: RoomMessage[]
  finalId?: string
  onMentionReply: (name: string) => void
  onExport: (messageId: string) => void
}) {
  const lastHumanId = messages.findLast((m) => isHumanRoomMessage(m) && !m.handoff)?.id
  const breaks = dayBreaks(messages)
  return messages.map((message) => (
    <Fragment key={message.id}>
    {message.createdAt && breaks.has(message.id) && <RoomDayDivider at={message.createdAt} />}
    {/* data-room-message: a handed-over requirement scrolls to its message. data-room-message-id: upstream #84 search focus. */}
    <div data-room-message={message.id} data-room-message-id={message.id} tabIndex={-1}
      className="flex flex-col rounded-lg focus-visible:outline-2 focus-visible:outline-accent-600">
      <RoomMessageRow
        roomId={roomId}
        members={members}
        message={message}
        finalDeliverable={message.final === true || message.id === finalId}
        recallable={message.id === lastHumanId}
        onMentionReply={onMentionReply}
        onExport={onExport}
      />
    </div>
    </Fragment>
  ))
})

/* -------------------------------------------------------------------------- */
/* Active Collaboration Room View                                             */
/* -------------------------------------------------------------------------- */

