import { mentionStartPattern, normalizeMentionName, type RoomMember } from './model'

export const trailingMention = new RegExp(`${mentionStartPattern}([^@＠\\r\\n]*)$`, 'u')

/** Members matching the @… being typed at the end of the text (moved out of RoomView unchanged). */
export function mentionCandidatesFor(text: string, members: ReadonlyArray<RoomMember>): RoomMember[] {
  const match = trailingMention.exec(text)
  if (!match) return []
  const rawQuery = match[1] ?? ''
  const query = normalizeMentionName(rawQuery)
  const closeAfterExact =
    /\s$/.test(rawQuery) &&
    members.some((m) => normalizeMentionName(m.name) === query) &&
    !members.some((m) => {
      const name = normalizeMentionName(m.name)
      return name.startsWith(`${query} `) || name.startsWith(`${query}·`)
    })
  return closeAfterExact ? [] : members.filter((m) => normalizeMentionName(m.name).includes(query))
}

/** Replace the trailing @… with the picked name, or add a mention at the end. */
export function withMention(previous: string, memberName: string): string {
  const start = trailingMention.exec(previous)?.index
  return start !== undefined
    ? `${previous.slice(0, start)}@${memberName} `
    : `${previous}${previous && !/\s$/.test(previous) ? ' ' : ''}@${memberName} `
}
