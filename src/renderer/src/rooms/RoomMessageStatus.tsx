import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { AlertCircle, Check, CheckCheck, CircleHelp, Loader2, Paperclip, RotateCw, Route, ScrollText } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { RoomMember, RoomMessage } from './model'
import { NO_REPLY_ERROR, resendRoomMessage, useRooms } from './roomStore'
import { messageRouteSteps, routeLineText } from './roomCoordinator'
import { findRetryTarget, retryRoomMember, roomDeliveryState } from './roomRetry'
import { failureKind, UNCERTAIN_NOTICE } from './roomDeliveryKind'
import { useUncertainRetry } from './RoomRetryConfirm'
import { useState } from 'react'
// GOXF #66: 群里的失败行只用白名单文字，原文收进「详情」。
import { deliveryFailureText, failureNoticeText } from './memberFailure'
import { FAILURE_LABEL } from './failureKind'

const retryButton = 'inline-flex items-center gap-1 rounded-full px-1 text-[11px] font-medium underline-offset-2 hover:underline disabled:opacity-50 disabled:no-underline'

/** Busy rooms first finish (or stop) the running round; a retry would stop it. */
const busyTitle = () => desktopCopy("这一轮还在进行，结束或停止后再重试", "Wait for this round to finish or stop it first")

/**
 * GOXF: under a human message — whether it got there (like a one-to-one
 * bubble's DeliveryState), who did not answer, and a retry per member.
 */
export function RoomDeliveryState({ roomId, message, members }: {
  roomId: string
  message: RoomMessage
  members: RoomMember[]
}) {
  useDesktopLocale()
  const speaking = useRooms((s) => Boolean(s.speakers[roomId]))
  const state = useRooms((s) => roomDeliveryState(s.rooms.find((r) => r.id === roomId)?.messages ?? [], message.id, speaking))
  const failures = message.failures ?? []
  const confirm = useUncertainRetry()
  return (
    <>
      {confirm.dialog}
      {state === 'replying' && (
        <span className="inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">
          <Loader2 className="size-3 animate-spin" aria-hidden /> {desktopCopy("已发出 · 回复中", "Delivered · replying")}
        </span>
      )}
      {state === 'sent' && (
        <span className="inline-flex items-center px-1 text-ink-muted" title={desktopCopy("已送达", "Delivered")}>
          <Check className="size-3" aria-label={desktopCopy("已送达", "Delivered")} />
        </span>
      )}
      {failures.map((raw) => {
        const kind = failureKind(raw, NO_REPLY_ERROR)
        const delivered = kind === 'received'
        const label = raw.kind && raw.kind !== 'app' && raw.kind !== 'unknown' ? FAILURE_LABEL[raw.kind] : undefined
        // A delivered message never reads as undelivered; one that may have arrived (GOXF #61) says so.
        const text = kind === 'uncertain'
          ? label ? `可能已送达，未确认（${label}）` : '可能已送达，未确认'
          : deliveryFailureText({ kind: raw.kind, delivered, noReply: raw.error === NO_REPLY_ERROR })
        const tone = kind === 'not-sent' ? 'text-status-attention-ink' : kind === 'uncertain' ? 'text-ink-secondary' : 'text-ink-muted'
        const Icon = delivered ? CheckCheck : kind === 'uncertain' ? CircleHelp : AlertCircle
        const member = members.find((m) => m.botId === raw.botId)
        return (
          <span key={raw.botId}
            className={cn('inline-flex flex-wrap items-center gap-1.5 px-1 text-[11px]', tone)}>
            <Icon className="size-3" aria-hidden />
            {desktopNotice(failures.length > 1 ? `@${raw.name}：${text}` : text)}
            {raw.error !== NO_REPLY_ERROR && <FailureDetail error={raw.error} />}
            {member && (
              <button
                type="button"
                disabled={speaking}
                title={speaking ? busyTitle() : desktopCopy("只让 @{0} 再回答这一条", "Ask only @{0} to answer this again", [member.name])}
                onClick={() => confirm.ask(kind === 'uncertain', member.name,
                  () => retryRoomMember(roomId, { messageId: message.id, botId: member.botId }))}
                className={cn(retryButton, kind === 'not-sent' ? 'text-status-attention-ink' : 'text-ink-secondary')}
              >
                <RotateCw className="size-3" aria-hidden /> {desktopCopy("重试", "Retry")}
              </button>
            )}
          </span>
        )
      })}
      {failures.length > 0 && (
        <button
          type="button"
          title={desktopCopy("把这条消息再发一次", "Post this message again")}
          onClick={() => {
            const unsure = failures.filter((f) => failureKind(f, NO_REPLY_ERROR) === 'uncertain').map((f) => f.name)
            confirm.ask(unsure.length > 0, unsure.join('、'), () => resendRoomMessage(roomId, message.id))
          }}
          className={cn(retryButton, 'text-status-attention-ink')}
        >
          <RotateCw className="size-3" aria-hidden /> {desktopCopy("再发一次", "Send again")}
        </button>
      )}
    </>
  )
}

/** GOXF: a notice line; 「X 本轮…」 gets a 重试 that asks X to answer the same message again. */
export function RoomNoticeRow({ roomId, message }: { roomId: string; message: RoomMessage }) {
  useDesktopLocale()
  const speaking = useRooms((s) => Boolean(s.speakers[roomId]))
  const target = useRooms((s) => {
    const room = s.rooms.find((r) => r.id === roomId)
    const found = room ? findRetryTarget(room, message.id) : undefined
    return found ? `${found.messageId}\u0000${found.botId}` : undefined
  })
  // GOXF #66: 有平台失败类型时写成「@X 类型，还没收到回复。」（白名单文字），原文放「详情」。
  const failure = useRooms((s) => {
    const room = s.rooms.find((r) => r.id === roomId)
    return room?.messages.flatMap((m) => m.failures ?? []).find((f) => f.noticeId === message.id)
  })
  const confirm = useUncertainRetry()
  // GOXF #61: a may-have-arrived notice keeps its own words, so the doubt stays visible.
  const uncertain = Boolean(failure?.uncertain) || message.text.endsWith(UNCERTAIN_NOTICE)
  const typed = failure && !uncertain ? failureNoticeText(failure.name, failure.kind, Boolean(failure.delivered)) : undefined
  return (
    <p className="mx-auto flex flex-wrap items-center justify-center gap-1.5 text-xs text-ink-muted">
      {confirm.dialog}
      {/* GOXF #83 群文件：附件发出 / 改发摘要的系统行带个图标。 */}
      {message.fileNote === 'sent' && <Paperclip className="size-3.5 shrink-0" aria-hidden />}
      {message.fileNote === 'summary' && <ScrollText className="size-3.5 shrink-0" aria-hidden />}
      {desktopNotice(typed ?? message.text)}
      {typed && failure && <FailureDetail error={failure.error} />}
      {target && (
        <button
          type="button"
          disabled={speaking}
          title={speaking ? busyTitle() : desktopCopy("让这位成员重新回答同一条", "Ask this member to answer the same message again")}
          onClick={() => {
            const [messageId, botId] = target.split('\u0000') as [string, string]
            const name = failure?.name ?? message.text.slice(0, -UNCERTAIN_NOTICE.length).trim()
            confirm.ask(uncertain, name, () => retryRoomMember(roomId, { messageId, botId, noticeId: message.id }))
          }}
          className={cn(retryButton, 'text-accent-700 dark:text-accent-400')}
        >
          <RotateCw className="size-3" aria-hidden /> {desktopCopy("重试", "Retry")}
        </button>
      )}
    </p>
  )
}

/** GOXF「谁来答」: one line per hand-over under the person's message (roomCoordinator.ts). */
export function RoomRoutedLine({ message }: { message: RoomMessage }) {
  useDesktopLocale()
  const steps = messageRouteSteps(message)
  if (!steps.length) return null
  return (
    <>
      {steps.map((step, i) => (
        <span
          key={i}
          data-testid="room-routed"
          title={desktopCopy("想换人，直接 @ 他。", "@-mention someone to choose who answers.")}
          className="inline-flex max-w-[76%] items-center gap-1 px-1 text-[11px] text-ink-muted"
        >
          <Route className="size-3 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">{routeLineText(step)}</span>
        </span>
      ))}
    </>
  )
}

/** GOXF #66: 「详情」——点开才看到原始报错（平台原文不直接贴进群里）。 */
function FailureDetail({ error }: { error: string }) {
  const [open, setOpen] = useState(false)
  if (!error.trim()) return null
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(retryButton, 'text-accent-700 dark:text-accent-400')}
      >
        {open ? desktopCopy('收起', 'Hide') : desktopCopy('详情', 'Details')}
      </button>
      {open && (
        <span className="basis-full rounded-md bg-sunken px-2 py-1 text-left text-[11px] break-all whitespace-pre-wrap text-ink-secondary select-text">
          {error}
        </span>
      )}
    </>
  )
}
