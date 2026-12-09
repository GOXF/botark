/**
 * GOXF #92: phone-side message actions (quote reply, 再发一次, 撤回) on top of the
 * desktop's own paths. Kept out of mobileSyncBridge.ts so that file doesn't grow.
 */
import type { ChatMessage } from '@/types'
import type { MobileSendCommand, MobileSendResult, MobileSyncedMessage } from '@shared/mobileSync'
import { createId } from '@shared/id'
import { useBotStore } from '@/store/botStore'
import { rememberVia, viaFor } from './mcpVia'
import { clearIgnoreNote, IGNORE_NOTE, isRecalled, recallMessage, stripIgnoreNote, useRecall } from '@/components/chat/goxfRecall'

/** Same id the desktop's 引用回复 stores (Grok entries lose their local prefix). */
function entryId(id: string): string {
  return id.replace(/^grok_(u_)?/, '')
}

/** A phone send: quote fields pass through; a pending 撤回 note is prefixed once, as the desktop Composer does. */
export function queueFromMobile(command: MobileSendCommand): MobileSendResult {
  const store = useBotStore.getState()
  const existing = store.messages[command.botId]?.find((m) => m.id === command.clientMessageId)
  const pending = !existing && Boolean(useRecall.getState().pending[command.botId])
  const text = existing && stripIgnoreNote(existing.text) === command.text.trim()
    ? existing.text // the phone re-sent the same command: match what was stored
    : pending ? `${IGNORE_NOTE}\n${command.text}` : command.text
  const replyToId = command.replyToId ? entryId(command.replyToId) : undefined
  const result = store.queueMobileMessage({
    ...command,
    text,
    ...(replyToId ? { replyToId } : {})
  })
  if (result.ok && pending) clearIgnoreNote(command.botId)
  if (result.ok && command.via) rememberVia(command.botId, result.messageId, command.text, command.via)
  return result
}

/** The visible user message a bot reply answered: the last one before it. */
export function askBefore(list: ChatMessage[], botMessageId: string): ChatMessage | undefined {
  const idx = list.findIndex((m) => m.id === botMessageId)
  if (idx < 0) return undefined
  const recalled = useRecall.getState().recalled[list[idx]!.botId]
  return list.slice(0, idx).findLast((m) => m.role === 'user' && !isRecalled(recalled, m))
}

function toDataUrl(a: NonNullable<ChatMessage['attachments']>[number]): string | undefined {
  return a.dataBase64 ? `data:${a.mimeType};base64,${a.dataBase64}` : undefined
}

/**
 * 再发一次 from a phone. A failed / unanswered message retries in place (the desktop's 重试);
 * any other user message is sent again as a new message; on a bot reply, the ask it answered is.
 */
export function resendFromMobile(botId: string, messageId: string): MobileSendResult | undefined {
  const store = useBotStore.getState()
  const list = store.messages[botId] ?? []
  const target = list.find((m) => m.id === messageId)
  if (!target) return undefined
  const ask = target.role === 'user' ? target : askBefore(list, messageId)
  if (!ask) return undefined
  if (ask.delivery === 'failed' || ask.delivery === 'no-reply') {
    void store.retryMessage(botId, ask.id)
    return { ok: true, messageId: ask.id }
  }
  const files = ask.attachments ?? []
  const attachments = files.flatMap((a) => {
    const dataUrl = toDataUrl(a)
    return dataUrl ? [{ name: a.name, mimeType: a.mimeType, dataUrl, size: a.size }] : []
  })
  // Files that only live on the platform can't go again; sending the text alone would quietly drop them.
  if (attachments.length < files.length) return { ok: false, status: 409, message: '附件已不在本机，无法再发一次' }
  return queueFromMobile({
    botId,
    text: stripIgnoreNote(ask.text),
    clientMessageId: createId('mobile_resend'),
    ...(attachments.length ? { attachments } : {}),
    ...(ask.replyQuote ? { replyQuote: ask.replyQuote, ...(ask.replyToId ? { replyToId: ask.replyToId } : {}) } : {})
  })
}

/** 撤回 from a phone: only the user's own messages, through the desktop's goxfRecall. */
export function recallFromMobile(botId: string, messageId: string): boolean {
  const m = useBotStore.getState().messages[botId]?.find((x) => x.id === messageId)
  if (!m || m.role !== 'user') return false
  recallMessage(m)
  return true
}

/** Snapshot fields for #92: quote, recall flag, and the text without the 撤回 note. */
export function mobileMessageExtras(m: ChatMessage): Pick<MobileSyncedMessage, 'text' | 'replyToId' | 'replyQuote' | 'recalled' | 'via'> {
  const recalled = m.role === 'user' && isRecalled(useRecall.getState().recalled[m.botId], m)
  const via = viaFor(m) // #96
  return {
    text: m.role === 'user' ? stripIgnoreNote(m.text) : m.text,
    ...(m.replyQuote ? { replyQuote: m.replyQuote, ...(m.replyToId ? { replyToId: m.replyToId } : {}) } : {}),
    ...(recalled ? { recalled: true as const } : {}),
    ...(via ? { via } : {})
  }
}
