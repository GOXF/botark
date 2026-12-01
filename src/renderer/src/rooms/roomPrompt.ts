/**
 * GOXF 群聊第 2 步「简短回复」: the one prompt frame every group member gets, on every platform
 * (写法 B, tested on Hark and Muse 2026-12-01: neither refused, both led with the conclusion).
 *
 *   这是一个多人协作群「<群名>」。成员：@A、@B，还有人类用户。你是 @<自己>，大家都能看到群里的聊天记录。
 *   群公告：…                       (the room's announcement, when set)
 *   请像在群里聊天一样简短回复：…      (short-reply rule + 点名 rule)
 *   …role / protocol lines…          (per seat; the caller decides)
 *   最近聊天（较长的消息只保留开头）：
 *   [名字] 内容                        (long ones cut to ~300 字 +「……（全文 N 字，已省略）」)
 *   请回复用户最后这条消息。
 *
 * Later turns in the same platform session (cursor > 0, same roomFrameKey) send only compactHeader,
 * the new messages since the member last spoke, and the closing line.
 *
 * Platform-neutral: nothing here knows Hark, Muse or Grok. 字 = Unicode code points.
 */
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import { attachmentLabel } from './roomAttachments'

/** A history message longer than this keeps only its first HEAD_CHARS 字. */
export const HEAD_CHARS = 300
/** The whole「最近聊天」block stays under this many 字 (OpenMausBot uses about 6000). */
export const HISTORY_CHARS = 6000
/** At most this many recent messages (the old 20-message window). */
export const HISTORY_COUNT = 20
/** An announcement longer than this is cut (it goes into every member's prompt). */
export const ANNOUNCEMENT_CHARS = 1000

export const SHORT_REPLY_RULE =
  '请像在群里聊天一样简短回复：第一句直接给结论，全文不超过 5 句；如果需要长内容（报告、代码、表格），只写结论，并注明「详见附件」。'
export const CREDIT_RULE = '别人做的事要点名是谁做的，不要说成是你做的。'

export const charCount = (text: string) => [...text].length

/** Cuts `text` to its first `head` 字 and says how long it was; short text comes back as is. */
export function clipLong(text: string, head = HEAD_CHARS): string {
  const chars = [...text]
  if (chars.length <= head) return text
  return `${chars.slice(0, head).join('').trimEnd()}……（全文 ${chars.length} 字，已省略）`
}

/** A message's text with its files and quoted references, in Chinese. */
export function promptMessageText(message: RoomMessage, text = message.text): string {
  return [
    text,
    ...(message.attachments ?? []).map(attachmentLabel),
    ...(message.references ?? []).map((ref) => `（附：${ref.label}）\n${ref.text}`)
  ].join('\n\n')
}

/** The room's announcement, trimmed; empty when none. */
export function roomAnnouncement(room: Pick<CollabRoom, 'announcement'>): string {
  const text = room.announcement?.trim() ?? ''
  return text ? clipLong(text, ANNOUNCEMENT_CHARS) : ''
}

export function headerLines(input: {
  title: string
  /** Members to list, already formatted (e.g. "@码农（写代码）"). */
  roster: string[]
  /** How this member is named: "@知识库员", "总控 @总控". */
  self: string
  announcement?: string
}): string[] {
  const roster = input.roster.length ? `成员：${input.roster.join('、')}，还有人类用户。` : '群里暂时没有其他成员，还有人类用户。'
  return [
    `这是一个多人协作群「${input.title}」。${roster}你是${input.self.startsWith('@') ? ' ' : ''}${input.self}，大家都能看到群里的聊天记录。`,
    input.announcement ? `群公告：${input.announcement}` : ''
  ].filter(Boolean)
}

export interface HistoryInput {
  /** Messages in order; tool requests already left out. */
  messages: RoomMessage[]
  /** Messages the member must see in full (the person's request, the post that assigned this turn). */
  focusIds: ReadonlySet<string>
  format?: (message: RoomMessage) => string
  maxChars?: number
  headChars?: number
}

/**
 * The「最近聊天」lines, newest kept first, under `maxChars` 字 in total.
 * Focus messages stay whole (cut only if they alone pass the cap); every other message longer
 * than `headChars` keeps its head and「全文 N 字」. Older messages drop out when the cap is reached.
 */
export function historyLines(input: HistoryInput): string[] {
  const maxChars = input.maxChars ?? HISTORY_CHARS
  const head = input.headChars ?? HEAD_CHARS
  const format = input.format ?? ((m: RoomMessage) => promptMessageText(m))
  const focus = input.messages.filter((m) => input.focusIds.has(m.id))
  // Lines are joined with "\n": count one 字 per line for it.
  const focusShare = Math.max(head, Math.floor(maxChars / Math.max(1, focus.length)) - 1)
  const lines = new Map<string, string>()
  let used = 0
  for (const m of focus) {
    const line = `[${m.author}] ${clipLong(format(m), focusShare)}`
    lines.set(m.id, line)
    used += charCount(line) + 1
  }
  for (const m of [...input.messages].reverse()) {
    if (lines.has(m.id)) continue
    const line = `[${m.author}] ${clipLong(format(m), head)}`
    const size = charCount(line) + 1
    if (used + size > maxChars) break
    lines.set(m.id, line)
    used += size
  }
  return input.messages.filter((m) => lines.has(m.id)).map((m) => lines.get(m.id)!)
}

export function historyBlock(lines: string[], sinceLastTurn = false): string {
  if (!lines.length) return ''
  return `${sinceLastTurn ? '你上次发言后的新消息' : '最近聊天'}（较长的消息只保留开头）：\n${lines.join('\n')}`
}

/**
 * GOXF: everything the full frame says that does not change turn to turn. When a member's session
 * already received the frame with the same key, later turns skip it (only the new messages go).
 */
export function roomFrameKey(
  room: Pick<CollabRoom, 'title' | 'members' | 'announcement' | 'coordinatorId' | 'mode'>,
  botId: string,
  seat?: 'coordinator' | 'backup'
): string {
  return JSON.stringify([
    room.title, room.members.map((m) => [m.botId, m.name]), room.announcement?.trim() ?? '',
    room.coordinatorId ?? '', room.mode, botId, seat ?? ''
  ])
}

/** The one-line frame for a member that already has the full one in its own session. */
export function compactHeader(title: string): string {
  return `（群「${title}」继续，成员和规则同前：简短回复，第一句给结论。）`
}

/** The closing line: whom to answer (a teammate's post that assigned this turn, else the person). */
export function closingLine(trigger: RoomMessage | undefined, member: Pick<RoomMember, 'botId'>): string {
  return trigger?.authorBotId && trigger.authorBotId !== member.botId
    ? `请回复 @${trigger.author} 最后这条消息。`
    : '请回复用户最后这条消息。'
}
