import type { CollabRoom, RoomMessage } from './model'

/**
 * GOXF 每人每小时上限（方案 docs/plans/rooms/feat-rooms-hourly-cap.md，效果图 v42-room-hourly-cap）。
 * `CollabRoom.hourlyCap`：没有 = 不限（默认）；N = 每位成员最近 60 分钟最多回 N 条。
 * 到上限的成员，别的成员 @ 他时先不送，消息下留一行灰字写几点恢复。
 * 用户自己 @ 不受限；总控 / 群管理员不受限（挡住他整群就停了）。
 */
export const HOUR_MS = 60 * 60 * 1000
export const HOURLY_CAP_MIN = 1
export const HOURLY_CAP_MAX = 200
export const HOURLY_CAP_DEFAULT = 20

/** cap = 当时的上限（灰字里写的条数），until = 几点恢复。 */
export interface CappedHandoff { botId: string; until: number; cap: number }

export function normalizeHourlyCap(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  return Math.max(HOURLY_CAP_MIN, Math.min(HOURLY_CAP_MAX, Math.round(raw)))
}

export function normalizeCapped(raw: unknown): CappedHandoff[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out = raw.filter((x): x is CappedHandoff =>
    Boolean(x) && typeof x.botId === 'string' && typeof x.until === 'number' && Number.isFinite(x.until) && typeof x.cap === 'number')
  return out.length ? out : undefined
}

/** 只数成员自己发出的回复：不含系统提示、本地行、失败占位。 */
function repliesOf(messages: ReadonlyArray<RoomMessage>, botId: string, now: number): number[] {
  return messages
    .filter((m) => m.authorBotId === botId && !m.notice && !m.localOnly && typeof m.createdAt === 'number' &&
      m.createdAt > now - HOUR_MS && m.createdAt <= now)
    .map((m) => m.createdAt!)
    .sort((a, b) => a - b)
}

/** 到上限时返回几点恢复（最早那条滑出 60 分钟窗口的时刻）；没到返回 undefined。 */
export function cappedUntil(room: Pick<CollabRoom, 'hourlyCap' | 'messages'>, botId: string, now = Date.now()): number | undefined {
  const cap = room.hourlyCap
  if (!cap) return
  const times = repliesOf(room.messages, botId, now)
  if (times.length < cap) return
  return times[times.length - cap]! + HOUR_MS
}

export function splitByHourly(
  room: Pick<CollabRoom, 'hourlyCap' | 'messages' | 'coordinatorId'>, botIds: string[], now = Date.now()
): { allowed: string[]; capped: CappedHandoff[] } {
  if (!room.hourlyCap) return { allowed: botIds, capped: [] }
  const allowed: string[] = []
  const capped: CappedHandoff[] = []
  for (const id of botIds) {
    const until = id === room.coordinatorId ? undefined : cappedUntil(room, id, now)
    if (until === undefined) allowed.push(id)
    else capped.push({ botId: id, until, cap: room.hourlyCap })
  }
  return { allowed, capped }
}

function clock(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 群聊里那行灰字。 */
export function cappedLine(name: string, cap: number, until: number): { text: string; after: string } {
  return { text: `@${name} 这一小时已回 ${cap} 条（上限），没有转交`, after: `${clock(until)} 后恢复` }
}
