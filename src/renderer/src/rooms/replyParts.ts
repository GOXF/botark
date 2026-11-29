/**
 * GOXF: a member (Hark especially) often answers one turn with several messages,
 * each opening with its own [HANDOFF] / [FINAL]. Joined as-is, only the first
 * header was read and the rest showed up as text. Read each part's header, drop
 * parts already posted, and give back one reply with a single header in front.
 */
const HANDOFF = /^\[HANDOFF\][\p{Zs}\t]*(\[[^\r\n]*\])[\p{Zs}\t]*(?:\r?\n|$)/iu
const FINAL = /^\[FINAL\](?:[\p{Zs}\t]*(?:\r?\n|$)|[\p{Zs}\t]+)/iu

function ids(json: string): string[] | undefined {
  try {
    const v: unknown = JSON.parse(json)
    return Array.isArray(v) && v.every((x): x is string => typeof x === 'string' && Boolean(x)) ? v : undefined
  } catch {
    return undefined
  }
}

const key = (s: string) => s.replace(/\s+/g, ' ').trim()

function readHeaders(raw: string): { body: string; handoff: string[]; final: boolean } {
  let body = raw.trimStart()
  const handoff: string[] = []
  let final = false
  for (;;) {
    const h = HANDOFF.exec(body)
    const list = h ? ids(h[1]!) : undefined
    if (h && list) {
      handoff.push(...list)
      body = body.slice(h[0].length).trimStart()
      continue
    }
    const f = FINAL.exec(body)
    if (!f) break
    final = true
    body = body.slice(f[0].length).trimStart()
  }
  return { body: body.trimEnd(), handoff, final }
}

/** `posted`: bodies this member already has in the room (compared without spaces). */
export function joinReplyParts(parts: string[], posted: ReadonlySet<string> = new Set()): string {
  const handoff = new Set<string>()
  let final = false
  const bodies: string[] = []
  const seen = new Set(posted)
  for (const raw of parts) {
    const part = readHeaders(raw)
    part.handoff.forEach((id) => handoff.add(id))
    final ||= part.final
    const k = key(part.body)
    if (!k || seen.has(k)) continue
    seen.add(k)
    bodies.push(part.body)
  }
  // One part, nothing dropped: keep it exactly as written.
  if (parts.length === 1 && bodies.length === 1) return parts[0]!.trim()
  const text = bodies.join('\n\n')
  // A handoff wins over [FINAL]: the turn prompt says FINAL only when nobody else needs to speak.
  if (handoff.size) return `[HANDOFF] ${JSON.stringify([...handoff])}\n${text}`
  return final ? `[FINAL] ${text}` : text
}

/** Bodies a member already posted in the room, for `joinReplyParts`. */
export function postedBodies(messages: ReadonlyArray<{ authorBotId?: string; text: string }>, botId: string): Set<string> {
  return new Set(messages.filter((m) => m.authorBotId === botId).map((m) => key(readHeaders(m.text).body)).filter(Boolean))
}
