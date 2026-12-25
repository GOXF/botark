import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { Fragment, memo, useState } from 'react'
import {
  ArrowRight,
  ArrowUpLeft,
  CalendarClock,
  Check,
  Copy,
  CornerDownRight,
  GitBranch,
  Hourglass,
  Maximize2,
  Quote,
  Undo2
} from 'lucide-react'
import { MarkdownText } from '@/components/chat/MarkdownText'
import { useT } from '@/lib/i18n'
import { BranchSourceBadge } from './RoomBranchControls'
import { blockedLine } from './handoffAllow'
import { cappedLine, normalizeCapped } from './hourlyCap'
import { collabChain } from './collabChain'
import { RoomChainDone } from './RoomCollabChain'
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
import { useBotStore } from '@/store/botStore'
import {
  isHumanRoomMessage,
  stripFinalPrefix,
  type CollabRoom,
  type RoomMember,
  type RoomMessage
} from './model'
import { submitBrief, useRooms } from './roomStore'
import { HandoffMessage, HandoffPicker } from './HandoffViews'
import { RoomMessageWidgets } from './RoomMessageWidgets'
import { RoomDeliveryState, RoomNoticeRow, RoomRoutedLine } from './RoomMessageStatus'
import { RoomAttachments, RoomReactButtons } from './RoomMessageExtras'
import { RoomMessageShell } from './RoomMessageMenu'
import { isShareable } from './roomShare'
import { openRoomShare, quoteRoomMessage, recallToComposer } from './roomComposerEvents'
import { HighlightMentions, ReferenceList, ToolExecutionCard } from './RoomMessageParts'
import { articleTarget, RoomReplyBody } from './RoomReplyBody'
import { RoomSourceLine } from './RoomSourceLine'
import { useOpenRoomDocument } from './RoomReadingPane'
import { RoomDayDivider } from './RoomScrollControls'
import { RoomCourtesyLine } from './RoomCourtesyLine'
import { dayBreaks } from './roomReading'
import { isNewTopicMarker, NewTopicDivider } from './RoomContextUi'
import { RoomStageNote, RoomStageTag } from './RoomStageTag'
import { RoomMemoryQueryLine } from './RoomMemoryUi'
import { isMemoryQueryMessage } from './roomMemoryView'
import { RoomRoundCapCard } from './RoomRoundCap'

export { ReferenceList, saveImage, type ImagePreview } from './RoomMessageParts'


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

const metaButton = 'press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] text-ink-muted hover:bg-hover hover:text-ink'

/** Exported for upstream #243's provenance test (re-exported from RoomView); roomId / recallable default when omitted. */
export const RoomMessageRow = memo(function RoomMessageRow({
  roomId = '',
  members,
  message,
  finalDeliverable,
  recallable = false,
  isLive = false,
  onMentionReply,
  onExport,
  onBranch,
  onSendToParent
}: {
  roomId?: string
  members: RoomMember[]
  message: RoomMessage
  finalDeliverable: boolean
  /** The newest human message: it can still be taken back. */
  recallable?: boolean
  /** Upstream #299: the streaming reply has no branch / send-to-parent actions yet. */
  isLive?: boolean
  onMentionReply: (memberName: string) => void
  onExport: (messageId: string) => void
  /** Upstream #299: branch a local room from this message. */
  onBranch?: (messageId: string) => void
  /** Upstream #299: post this reply back to the parent room (branch rooms only). */
  onSendToParent?: (messageId: string) => void
}) {
  useDesktopLocale()
  const t = useT()
  const member = members.find((m) => message.authorBotId ? m.botId === message.authorBotId : m.name === message.author)
  const authorBotId = message.authorBotId ?? member?.botId
  const bot = useBotStore((s) => authorBotId ? s.bots.find((b) => b.id === authorBotId) : undefined)
  const [copied, setCopied] = useState(false)
  const openDoc = useOpenRoomDocument(roomId, member, bot)

  if (isNewTopicMarker(message)) return <NewTopicDivider />
  if (message.notice) {
    return <RoomNoticeRow roomId={roomId} message={message} />
  }
  // GOXF #71：成员查群记忆的结果只留一行灰字，点开看内容。
  if (isMemoryQueryMessage(message)) return <RoomMemoryQueryLine message={message} />
  // GOXF #98：只回客套话的成员消息折成一行灰字。
  if (message.courtesy) return <RoomCourtesyLine message={message} />
  if (!message.authorBotId && message.author === 'Tool') {
    return <ToolExecutionCard message={message} />
  }

  if (message.handoff) return <HandoffMessage message={message} />

  if (isHumanRoomMessage(message)) {
    const fromSlack = message.author.startsWith('Slack ')
    return (
      <div className="group mx-auto flex w-full max-w-[780px] flex-col items-end gap-1 animate-veil-in">
        {fromSlack && (
          <span className="inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">
            <ArkSlackWeaveSvg className="size-3" /> {message.author.replace(/^Slack\s+/, '')}
          </span>
        )}
        {/* Upstream #243: a brief a scheduled prompt posted. */}
        {message.scheduleId && (
          <span className="inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted" title={message.scheduleId}>
            <CalendarClock className="size-3" aria-hidden /> {desktopCopy("定时任务", "Scheduled")}
          </span>
        )}
        {message.branchSource && <BranchSourceBadge source={message.branchSource} />}
        <div className="max-w-[76%] rounded-[20px] bg-bubble-user px-4 py-2.5 text-[14px] leading-[22px] whitespace-pre-wrap break-words text-main">
          <HighlightMentions text={message.text} members={members} invert />
        </div>
        <RoomRoutedLine message={message} />
        {message.attachments && message.attachments.length > 0 && (
          <RoomAttachments files={message.attachments} />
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
            <button type="button" title="停掉这一轮，原文回到输入框" onClick={() => recallToComposer(roomId, message.id)} className={metaButton}>
              <Undo2 className="size-3" aria-hidden /> 撤回
            </button>
          )}
          {onBranch && !isLive && (
            <button type="button" data-testid="room-branch-from-here" onClick={() => onBranch(message.id)} className={metaButton}>
              <GitBranch className="size-3" aria-hidden />
              {t('Branch from here')}
            </button>
          )}
          <RoomDeliveryState roomId={roomId} message={message} members={members} />
        </div>
      </div>
    )
  }

  const cleanText = finalDeliverable ? stripFinalPrefix(message.text) : message.text
  const handoffs = message.handoffBotIds?.flatMap((id) => {
    const target = members.find((m) => m.botId === id)
    return target ? [target.name] : []
  })

  const blocked = message.handoffBlocked?.map((id) => members.find((m) => m.botId === id)?.name ?? id)
  const capped = normalizeCapped(message.handoffCapped)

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
              <RoomStageTag stage={message.stage} text={message.text} />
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
              {onSendToParent && !isLive && Boolean(cleanText.trim()) && (
                <button
                  type="button"
                  data-testid="room-send-to-parent"
                  onClick={() => onSendToParent(message.id)}
                  title={t('Send conclusion to parent room')}
                  aria-label={t('Send conclusion to parent room')}
                  className="press-icon grid size-7 place-items-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink"
                >
                  <ArrowUpLeft className="size-3.5" />
                </button>
              )}
              {onBranch && !isLive && (
                <button
                  type="button"
                  data-testid="room-branch-from-here"
                  onClick={() => onBranch(message.id)}
                  title={t('Branch from here')}
                  aria-label={t('Branch from here')}
                  className="press-icon grid size-7 place-items-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink"
                >
                  <GitBranch className="size-3.5" />
                </button>
              )}
            </div>
          </div>
          <div className="px-5 py-4 text-[14px] leading-[23px] text-ink">
            <MarkdownText text={cleanText} />
            <RoomMessageWidgets roomId={roomId} message={message} member={member} />
            <RoomStageNote stage={message.stage} text={message.text} />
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
        <RoomSourceLine message={message} />
        <div className="mb-1 flex items-center gap-2 text-[12.5px]">
          <span className="font-semibold tracking-tight text-ink">{message.author}</span>
          <RoomStageTag stage={message.stage} text={message.text} />
          {message.takeoverOf && (
            <span className="rounded-full bg-sunken px-1.5 py-0.5 text-[11px] text-ink-secondary">
              {desktopCopy('接手 {0}', 'Took over from {0}', [message.takeoverOf])}
            </span>
          )}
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
        <RoomStageNote stage={message.stage} text={message.text} />
        {/* GOXF #102：名单外的 @ 没有转交。 */}
        {Boolean(blocked?.length) && (
          <div title="可在群设置「成员视角」里改" className="mt-1 flex items-center gap-1.5 px-1 text-[12px] text-ink-muted">
            <CornerDownRight className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{blockedLine(message.author, blocked!)}</span>
          </div>
        )}
        {/* GOXF 每人每小时上限：对方到上限，没有转交。 */}
        {capped?.map((c) => {
          const line = cappedLine(members.find((m) => m.botId === c.botId)?.name ?? c.botId, c.cap, c.until)
          return (
            <div key={c.botId} title="可在群设置「调度 · 每人每小时」里改" className="mt-1 flex items-center gap-1.5 px-1 text-[12px] text-ink-muted">
              <Hourglass className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{line.text}</span>
              <span className="shrink-0">· {line.after}</span>
            </div>
          )
        })}
        {message.media && message.media.length > 0 && (
          <div className="mt-1.5">
            <MediaParts parts={message.media} accountId={message.mediaSource?.accountId ?? member?.accountId} scope={message.mediaSource}
              onOpenDoc={(target) => openDoc(target)} />
          </div>
        )}
        <RoomMessageWidgets roomId={roomId} message={message} member={member} />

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
          {isShareable(message) && (
            <button type="button" onClick={() => openRoomShare(roomId, message.id)} className={metaButton}>
              <ArkExportDocSvg className="size-3" aria-hidden />{desktopCopy("分享", "Share")}
            </button>
          )}
          {onBranch && !isLive && (
            <button type="button" data-testid="room-branch-from-here" onClick={() => onBranch(message.id)} className={metaButton}>
              <GitBranch className="size-3" aria-hidden />
              {t('Branch from here')}
            </button>
          )}
          {onSendToParent && !isLive && Boolean(cleanText.trim()) && (
            <button type="button" data-testid="room-send-to-parent" onClick={() => onSendToParent(message.id)} className={metaButton}>
              <ArrowUpLeft className="size-3" aria-hidden />
              {t('Send to parent')}
            </button>
          )}
          <RoomReactButtons roomId={roomId} message={message} />
        </div>
      </div>
    </article>
  )
})

export const RoomTranscript = memo(function RoomTranscript({
  roomId, members, messages, finalId, liveMessageId, onMentionReply, onExport, onBranch, onSendToParent
}: {
  roomId: string
  members: RoomMember[]
  messages: RoomMessage[]
  finalId?: string
  liveMessageId?: string
  onMentionReply: (name: string) => void
  onExport: (messageId: string) => void
  onBranch?: (messageId: string) => void
  onSendToParent?: (messageId: string) => void
}) {
  const lastHumanId = messages.findLast((m) => isHumanRoomMessage(m) && !m.handoff)?.id
  const breaks = dayBreaks(messages)
  // GOXF #103：一轮结束后，用户消息下收起成一行「本轮 N 棒」；进行中的那一轮在运行条上显示。
  const running = useRooms((s) => Boolean(s.speakers[roomId]))
  return messages.map((message) => (
    <Fragment key={message.id}>
    {message.createdAt && breaks.has(message.id) && <RoomDayDivider at={message.createdAt} />}
    {/* data-room-message: a handed-over requirement scrolls to its message. data-room-message-id: upstream #84 search focus. */}
    <RoomMessageShell roomId={roomId} message={message} recallable={message.id === lastHumanId}>
      <RoomMessageRow
        roomId={roomId}
        members={members}
        message={message}
        finalDeliverable={message.final === true || message.id === finalId}
        recallable={message.id === lastHumanId}
        isLive={message.id === liveMessageId}
        onMentionReply={onMentionReply}
        onExport={onExport}
        onBranch={onBranch}
        onSendToParent={onSendToParent}
      />
    </RoomMessageShell>
    {isHumanRoomMessage(message) && !message.handoff && !(running && message.id === lastHumanId) && (
      <div className="mx-auto -mt-3 flex w-full max-w-[780px] justify-end"><RoomChainDone hops={collabChain(messages, message.id)} /></div>
    )}
    {/* GOXF #69: the auto chat limit card sits under the message where the round stopped. */}
    <RoomRoundCapCard roomId={roomId} afterId={message.id} />
    </Fragment>
  ))
})

/* -------------------------------------------------------------------------- */
/* Active Collaboration Room View                                             */
/* -------------------------------------------------------------------------- */

