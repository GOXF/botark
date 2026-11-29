/**
 * GOXF 阅读体验: how a member's long reply is shown. Hark answers with a few
 * opening sentences followed by a summary / document card, joined into one
 * markdown text. The opening stays a plain bubble; only the long part folds
 * into the article card, titled by its own first heading.
 * Shared by the group chat (RoomReplyBody) and the 1:1 chat (MessageBubble).
 */

/** A long or structured reply reads as an article card (thresholds unchanged). */
export function isLongReply(text: string): boolean {
  return text.length > 360 && (/(^|\n)#{1,4}\s+|\n\|.+\|\n|```/.test(text) || text.length > 800)
}

/** The reply's first heading anywhere, or undefined when it has none. */
export function firstHeading(text: string): string | undefined {
  const match = /^(?:---[\s\S]*?---\s*)?#+\s+(.+)$/m.exec(text)
  return cleanTitle(match?.[1])
}

/** An opening longer than this is part of the article, not a bubble. */
export const LEAD_MAX_CHARS = 400

export interface LongReplySplit {
  /** Opening paragraphs shown as a normal bubble ('' when there is none). */
  lead: string
  /** The long part: what the side panel opens. */
  article: string
  /** Card title: the article's own first-line heading, else its first heading. */
  title?: string
  /** What the card body renders: the article without its title line when that line is the title. */
  body: string
}

/** Where the first heading, table row or code fence starts, or -1. */
function structureStart(text: string): number {
  const match = /^(?:#{1,6}\s+\S|\|.+\||```)/m.exec(text)
  return match ? match.index : -1
}

function cleanTitle(raw: string | undefined): string | undefined {
  return raw?.replace(/[*`]/g, '').replace(/\s+#+\s*$/, '').trim() || undefined
}

/** The article's title and body: a heading on its first line with text after it is the title. */
function titled(article: string): Pick<LongReplySplit, 'title' | 'body'> {
  const match = /^#{1,6}\s+(.+)(?:\n|$)/.exec(article)
  const rest = match ? article.slice(match[0].length).trim() : ''
  const title = match && rest ? cleanTitle(match[1]) : undefined
  if (title) return { title, body: rest }
  return { title: firstHeading(article), body: article }
}

/**
 * Splits a long reply into its opening bubble and the article card, or returns
 * null when the reply is short (one bubble). Without a short opening, or when
 * the rest alone would not be long, the whole reply is the article as before.
 */
export function splitLongReply(text: string): LongReplySplit | null {
  if (!isLongReply(text)) return null
  const at = structureStart(text)
  const lead = at > 0 ? text.slice(0, at).trim() : ''
  const rest = at > 0 ? text.slice(at).trim() : ''
  if (lead && !lead.startsWith('---') && lead.length <= LEAD_MAX_CHARS && isLongReply(rest)) {
    return { lead, article: rest, ...titled(rest) }
  }
  const article = text.trim()
  return { lead: '', article, ...titled(article) }
}
