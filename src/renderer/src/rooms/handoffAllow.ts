import type { CollabRoom, RoomMember } from './model'

/**
 * GOXF #102 成员交接白名单（方案 docs/plans/rooms/feat-rooms-handoff-allow.md，效果图 v40-room-handoff-allow）。
 * `CollabRoom.handoffAllow[botId]`：没有这一项 = 所有人（和以前一样）；`[]` = 不派活；`[id]` = 只交给这一位。
 * 总控座位、群管理员不受限制；用户自己 @ 谁不受限制；接力工作流的顺序是用户排的，也不受限制。
 */
export type HandoffAllow = Record<string, string[]>
export type AllowChoice = 'all' | 'none' | string

/** 读存储 / 成员变动后规整：去掉不在群里的人和自己。 */
export function normalizeHandoffAllow(raw: unknown, members?: ReadonlyArray<Pick<RoomMember, 'botId'>>): HandoffAllow | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const inRoom = members ? new Set(members.map((m) => m.botId)) : undefined
  const out: HandoffAllow = {}
  for (const [botId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list) || (inRoom && !inRoom.has(botId))) continue
    const ids = [...new Set(list.filter((id): id is string => typeof id === 'string' && Boolean(id) && id !== botId && (!inRoom || inRoom.has(id))))]
    // 名单里的人都离群了：退回「所有人」，而不是悄悄变成「不派活」。
    if (ids.length || !list.length) out[botId] = ids
  }
  return Object.keys(out).length ? out : undefined
}

export function allowChoice(room: Pick<CollabRoom, 'handoffAllow'>, botId: string): AllowChoice {
  const list = room.handoffAllow?.[botId]
  if (!list) return 'all'
  return list.length ? list[0]! : 'none'
}

export function withAllowChoice(room: CollabRoom, botId: string, choice: AllowChoice): HandoffAllow | undefined {
  const next: Record<string, string[]> = { ...(room.handoffAllow ?? {}) }
  if (choice === 'all') delete next[botId]
  else next[botId] = choice === 'none' ? [] : [choice]
  return normalizeHandoffAllow(next, room.members)
}

/** 这位成员能交给的人；undefined = 不限制。 */
export function allowedTargets(room: Pick<CollabRoom, 'handoffAllow'>, speakerId: string): ReadonlySet<string> | undefined {
  const list = room.handoffAllow?.[speakerId]
  return list ? new Set(list) : undefined
}

/** 按名单分成送达的和挡下的。 */
export function splitByAllow(room: Pick<CollabRoom, 'handoffAllow'>, speakerId: string, botIds: string[]): { allowed: string[]; blocked: string[] } {
  const allow = allowedTargets(room, speakerId)
  if (!allow) return { allowed: botIds, blocked: [] }
  return { allowed: botIds.filter((id) => allow.has(id)), blocked: botIds.filter((id) => !allow.has(id) && id !== speakerId) }
}

/** 提示词：说话人有名单时的一句话。 */
export function allowPromptLine(room: CollabRoom, speakerId: string): string | undefined {
  const allow = allowedTargets(room, speakerId)
  if (!allow) return
  const names = room.members.filter((m) => allow.has(m.botId)).map((m) => '@' + m.name)
  return names.length
    ? `你只能把活交给：${names.join('、')}。点名其他成员不会送达。`
    : '这个群里你不派活：直接回答，不要 @ 其他成员请他们发言。'
}

/** 群聊里挡下的那行字。 */
export function blockedLine(speaker: string, targets: string[]): string {
  return `${targets.map((n) => '@' + n).join('、')} 不在 @${speaker} 的可交给名单里，没有转交`
}
