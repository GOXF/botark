import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { memo, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  AlertCircle,
  Quote,
  RotateCw,
  Undo2,
  X,
  CheckCheck
} from 'lucide-react'
import { MarkdownText } from '@/components/chat/MarkdownText'
import { ToolChips } from '@/components/chat/MessageBubble'
import { MediaParts } from '@/components/chat/MediaPreview'
import { formatClock } from '@/lib/format'
import { ImageLightbox } from '@/components/chat/ImageLightbox'
import {
  ArkConsensusSealSvg,
  ArkExportDocSvg,
  ArkHandoffCurveSvg,
  ArkMcpNodeSvg,
  ArkMentionLoopSvg,
  ArkSlackWeaveSvg
} from '@/components/ui/ArkGlyphs'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import {
  isHumanRoomMessage,
  splitMentionSegments,
  stripFinalPrefix,
  type CollabRoom,
  type RoomMember,
  type RoomMessage,
  type RoomReference
} from './model'
import {
  NO_REPLY_ERROR,
  recallRoomMessage,
  resendRoomMessage,
  submitBrief,
  useRooms
} from './roomStore'
import { HandoffMessage, HandoffPicker } from './HandoffViews'
import { RoomMessageWidgets } from './RoomMessageWidgets'


function HighlightMentions({
  text,
  members,
  invert = false
}: {
  text: string
  members: ReadonlyArray<RoomMember>
  invert?: boolean
}) {
  const segments = splitMentionSegments(text, members)
  return (
    <>
      {segments.map((seg, i) =>
        seg.member ? (
          <span
            key={i}
            className={cn(
              'inline-flex items-center rounded-md px-1.5 py-0.2 text-[12.5px] font-semibold',
              invert ? 'bg-canvas/18 text-main' : 'bg-hover text-ink'
            )}
          >
            {seg.text}
          </span>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  )
}

function ToolExecutionCard({ message }: { message: RoomMessage }) {
  const [expanded, setExpanded] = useState(false)
  const lines = message.text.split('\n')
  const summary = lines[0]?.trim().slice(0, 72) || 'workspace'

  return (
    <div className="mx-auto w-full max-w-[780px] pl-11 animate-veil-in">
      <div className="inline-flex max-w-full flex-col overflow-hidden rounded-xl border border-line bg-sunken/45">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 px-3 py-1.5 text-left text-[12px] text-ink-secondary hover:bg-hover/60"
        >
          <ArkMcpNodeSvg className="size-3.5 text-accent-600" />
          <span className="truncate font-mono text-[11.5px]">{summary}</span>
          <ChevronDown
            className={cn(
              'ml-1 size-3.5 shrink-0 text-ink-muted transition-transform duration-150',
              expanded && 'rotate-180'
            )}
          />
        </button>
        {expanded && (
          <pre className="max-h-56 overflow-auto border-t border-line bg-surface/60 px-3.5 py-2.5 font-mono text-[11.5px] leading-[17px] whitespace-pre-wrap text-ink-secondary">
            {message.text}
          </pre>
        )}
      </div>
    </div>
  )
}

export type ImagePreview = { src: string; name: string }

export const onlyPictures = (files: FileList) => Array.from(files).filter((file) => file.type.startsWith('image/'))

export function saveImage(preview: ImagePreview) {
  const a = document.createElement('a')
  a.href = preview.src
  a.download = preview.name
  a.click()
}

/** Pictures on a human room message; after a restart only their names remain. */
function RoomPictures({ files }: { files: NonNullable<RoomMessage['attachments']> }) {
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  return (
    <div className="flex max-w-[76%] flex-wrap justify-end gap-1.5">
      {preview && (
        <ImageLightbox src={preview.src} alt={preview.name} filename={preview.name}
          onSave={() => saveImage(preview)} onClose={() => setPreview(null)} />
      )}
      {files.map((file) => {
        const src = file.dataBase64 ? `data:${file.mimeType};base64,${file.dataBase64}` : undefined
        return src ? (
          <button key={file.id} type="button" title={file.name} onClick={() => setPreview({ src, name: file.name })}
            className="cursor-zoom-in rounded-xl">
            <img src={src} alt={file.name} className="max-h-48 max-w-60 rounded-xl object-cover ring-1 ring-line/60" />
          </button>
        ) : (
          <span key={file.id} className="rounded-full bg-hover px-2.5 py-1 text-[12px] text-ink-muted">[图片] {file.name}</span>
        )
      })}
    </div>
  )
}

export function ReferenceList({ references, onRemove }: {
  references: RoomReference[]
  onRemove?: (index: number) => void
}) {
  useDesktopLocale()
  return (
    <ul aria-label={desktopCopy("随附资料", "Attachments")} className="grid gap-1">
      {references.map((ref, index) => (
        <li key={index} className="flex items-start gap-2 rounded-md bg-sunken px-2 py-1 text-xs text-ink-secondary">
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer break-words">{ref.label}</summary>
            <pre className="my-1 max-h-48 overflow-auto whitespace-pre-wrap break-words">{ref.text}</pre>
          </details>
          {onRemove && (
            <button type="button" aria-label={desktopCopy("移除 {0}", "Remove {0}", [(ref.label)])} onClick={() => onRemove(index)}>
              <X className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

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
            <RoomMessageWidgets roomId={roomId} message={message} member={member} />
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
          {Boolean(handoffs?.length) && (
            <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-muted">
              <ArkHandoffCurveSvg className="size-3 text-accent-600" />
              {handoffs?.join(' · ')}
            </span>
          )}
        </div>

        {message.tools && message.tools.length > 0 && <ToolChips tools={message.tools} />}
        {cleanText && (
          <div className="rounded-2xl bg-bubble px-4 py-3 text-[14px] leading-[22px] text-ink">
            <MarkdownText text={cleanText} />
          </div>
        )}
        {message.media && message.media.length > 0 && (
          <div className="mt-1.5">
            <MediaParts parts={message.media} accountId={member?.accountId} />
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
  return messages.map((message) => (
    // data-room-message: a handed-over requirement scrolls to its message. data-room-message-id: upstream #84 search focus.
    <div key={message.id} data-room-message={message.id} data-room-message-id={message.id} tabIndex={-1}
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
  ))
})

/* -------------------------------------------------------------------------- */
/* Active Collaboration Room View                                             */
/* -------------------------------------------------------------------------- */

