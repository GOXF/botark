/**
 * GOXF: who answers a message in an auto room when nobody is @-named and there is no
 * administrator. Before this, the first online member always answered. Now each member is
 * scored on its own name and description against the message's words, with a small bonus
 * for the member who answered the person last; only a clear winner replaces the old pick.
 * No model, no network. Idea from OpenMausBot's room routing (Apache-2.0); our own code.
 */
import type { RoomMember, RoomMessage } from './model'
import { isHumanRoomMessage } from './model'

export interface RouteProfile {
  member: RoomMember
  /** The bot's name and description as the person wrote them. */
  text: string
}

export interface RoutePick {
  member: RoomMember
  score: number
  /** The words that matched, for the line under the message. */
  words: string[]
}

const NAME_SCORE = 3
const LAST_SPEAKER_SCORE = 1
/** A pick needs at least this score and this lead over the runner-up. */
const MIN_SCORE = 2
const MIN_LEAD = 2
const STOP = new Set(['一下', '一个', '这个', '那个', '我们', '你们', '他们', '可以', '帮我', '请你', '麻烦', '什么', '怎么', '如何', '现在', '然后', '还有', '是否', '能否', '没有', '需要', '看看', 'the', 'and', 'for', 'you', 'please', 'help', 'with', 'this', 'that'])

/** Latin words (2+ letters) and Han character pairs, lower-cased, without filler words. */
export function routeWords(text: string): string[] {
  const out = new Set<string>()
  const lower = text.toLowerCase()
  for (const m of lower.matchAll(/[a-z][a-z0-9+#.-]{1,}/g)) if (!STOP.has(m[0])) out.add(m[0].replace(/[.-]+$/, ''))
  for (const run of lower.match(/\p{Script=Han}+/gu) ?? []) {
    for (let i = 0; i + 1 < run.length; i++) {
      const pair = run.slice(i, i + 2)
      if (!STOP.has(pair)) out.add(pair)
    }
  }
  return [...out]
}

/** Joins matched Han pairs that run on in the message (公众 + 众号 → 公众号) for display. */
export function joinHits(text: string, hits: string[]): string[] {
  const set = new Set(hits)
  const out: string[] = []
  for (const run of text.toLowerCase().match(/\p{Script=Han}+/gu) ?? []) {
    let start = -1
    for (let i = 0; i + 1 <= run.length; i++) {
      const ok = i + 1 < run.length && set.has(run.slice(i, i + 2))
      if (ok && start < 0) start = i
      if (!ok && start >= 0) { out.push(run.slice(start, i + 1)); start = -1 }
    }
  }
  for (const h of hits) if (!/\p{Script=Han}/u.test(h)) out.push(h)
  return [...new Set(out)]
}

/** The member who answered the last earlier human message, if any. */
export function lastAnswerer(messages: RoomMessage[], before: number): string | undefined {
  for (let i = Math.min(before, messages.length) - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.authorBotId && !m.notice) {
      const asked = messages.slice(0, i).some(isHumanRoomMessage)
      return asked ? m.authorBotId : undefined
    }
  }
  return undefined
}

export interface RouteRanking {
  /** Every candidate, best first. */
  ranked: RoutePick[]
  /** The clear winner, if any. */
  pick?: RoutePick
  /** Two or more members fit about equally well (no clear winner, but more than one match). */
  contested: boolean
}

/** Scores every candidate on its name and description against the message. */
export function rankResponders(text: string, candidates: RouteProfile[], lastBotId?: string): RouteRanking {
  const words = routeWords(text)
  const lower = text.toLowerCase()
  const ranked = candidates.map(({ member, text: profile }) => {
    const hay = profile.toLowerCase()
    const hits = words.filter((w) => hay.includes(w))
    const named = member.name.trim() && lower.includes(member.name.trim().toLowerCase())
    const score = hits.length + (named ? NAME_SCORE : 0) + (member.botId === lastBotId ? LAST_SPEAKER_SCORE : 0)
    return { member, score, words: (named ? [member.name.trim(), ...joinHits(text, hits)] : joinHits(text, hits)).slice(0, 4) }
  }).sort((a, b) => b.score - a.score)
  const [best, next] = ranked
  // GOXF #70: a member named in the message (without @) needs no lead, unless the runner-up was named too.
  const named = (r?: RoutePick) => Boolean(r && r.words[0] === r.member.name.trim() && r.member.name.trim())
  const lead = best ? best.score - (next?.score ?? 0) : 0
  const clear = candidates.length >= 2 && best && best.score >= MIN_SCORE && best.words.length > 0 &&
    (lead >= MIN_LEAD || (lead > 0 && named(best) && !named(next)))
  const contested = !clear && ranked.filter((r) => r.score >= MIN_SCORE && r.words.length > 0).length >= 2
  return { ranked, ...(clear ? { pick: best } : {}), contested }
}

/** The clear winner for this message, or undefined to keep the old first-online pick. */
export function pickResponder(text: string, candidates: RouteProfile[], lastBotId?: string): RoutePick | undefined {
  return rankResponders(text, candidates, lastBotId).pick
}
