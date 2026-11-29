import { isSameDay } from '@/lib/format'
import { isHumanRoomMessage, type RoomMessage } from './model'

/**
 * GOXF 阅读体验: pure helpers for the group transcript (window, arrivals,
 * day dividers, long replies). Mirrors MessageList / MessageBubble.
 */

/** Messages rendered at first; older ones come in pages of the same size. */
export const ROOM_WINDOW = 60

/** How many of the oldest messages stay unrendered, keeping a focused message in view. */
export function hiddenCount(total: number, visible: number, focusIndex = -1): number {
  const focusCount = focusIndex < 0 ? 0 : total - focusIndex
  return Math.max(0, total - Math.max(visible, focusCount))
}

/** A message the user sent here themself (a Slack relay or handover is not "mine"). */
export function isOwnRoomMessage(message: RoomMessage): boolean {
  return !message.notice && isHumanRoomMessage(message) && !message.handoff && !message.author.startsWith('Slack ')
}

/**
 * What arrived since the last render: whether the user sent something (jump to it),
 * and how many other messages came in (counted as unseen while scrolled up).
 */
export function roomArrivals(
  messages: ReadonlyArray<RoomMessage>,
  oldCount: number,
  oldLastId: string | undefined
): { own: boolean; others: number } {
  const last = messages[messages.length - 1]
  if (!last || last.id === oldLastId || messages.length <= oldCount) return { own: false, others: 0 }
  const added = messages.slice(oldCount)
  return {
    own: added.some(isOwnRoomMessage),
    others: added.filter((m) => !m.notice && !isOwnRoomMessage(m)).length
  }
}

/** Ids of messages that open a new day (the first dated message always does). */
export function dayBreaks(messages: ReadonlyArray<RoomMessage>): Set<string> {
  const breaks = new Set<string>()
  let lastAt: number | undefined
  for (const message of messages) {
    if (!message.createdAt) continue
    if (lastAt === undefined || !isSameDay(lastAt, message.createdAt)) breaks.add(message.id)
    lastAt = message.createdAt
  }
  return breaks
}

/** Same rule as MessageBubble: a long or structured reply reads as an article card. */
export function isLongRoomReply(text: string): boolean {
  return text.length > 360 && (/(^|\n)#{1,4}\s+|\n\|.+\|\n|```/.test(text) || text.length > 800)
}

/** Longer than this, the article card shows a preview with 展开全文. */
export const ARTICLE_PREVIEW_CHARS = 720

/** The reply's first heading, or undefined when it has none. */
export function replyTitle(text: string): string | undefined {
  const match = /^(?:---[\s\S]*?---\s*)?#+\s+(.+)$/m.exec(text)
  return match?.[1]?.replace(/[*`]/g, '').trim() || undefined
}

/** Live status phrase with its emoji, like TypingIndicator ("🔎 正在检查代码仓库。"). */
export function livePhrase(live: { line?: string; emoji?: string } | undefined): string {
  if (!live?.line) return ''
  return `${live.emoji ? `${live.emoji} ` : ''}${live.line}`.trim()
}
