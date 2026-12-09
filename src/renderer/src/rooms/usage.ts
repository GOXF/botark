import { desktopCopy } from '@/lib/desktopCopy'

/**
 * GOXF #77 群用量与预算（效果图 v44-room-usage-budget；参考 docs/references/pibot.md「这次用了多少」）。
 * 只数 BotArk 自己发给成员的轮次：成功一次 = 发出 1 条，记等待时长；失败一次记失败。存在本机，按本地日期分天，保留 30 天。
 * 预算：`dailyCap` 本群每天最多发出 N 条；`roundMinutes` 单轮最长 T 分钟。都没有 = 不限（默认）。
 */
export const USAGE_KEEP_DAYS = 30
export const DAILY_CAP_MIN = 1
export const DAILY_CAP_MAX = 2000
export const DAILY_CAP_DEFAULT = 120
export const ROUND_MINUTES_MIN = 1
export const ROUND_MINUTES_MAX = 240
export const ROUND_MINUTES_DEFAULT = 20

export interface MemberUsage { sent: number; waitMs: number; failed: number }
/** One local day: `day` = YYYY-MM-DD, `members` keyed by botId. */
export interface RoomUsageDay { day: string; members: Record<string, MemberUsage> }

export function dayKey(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function clampInt(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  return Math.max(min, Math.min(max, Math.round(raw)))
}

export const normalizeDailyCap = (raw: unknown) => clampInt(raw, DAILY_CAP_MIN, DAILY_CAP_MAX)
export const normalizeRoundMinutes = (raw: unknown) => clampInt(raw, ROUND_MINUTES_MIN, ROUND_MINUTES_MAX)

const count = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0)

/** Old rooms have no usage: undefined. Drops malformed days and anything past 30 days. */
export function normalizeUsage(raw: unknown, now = Date.now()): RoomUsageDay[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const days: RoomUsageDay[] = []
  for (const d of raw) {
    if (!d || typeof d.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.day) || !d.members || typeof d.members !== 'object') continue
    const members: Record<string, MemberUsage> = {}
    for (const [botId, m] of Object.entries(d.members as Record<string, Partial<MemberUsage>>)) {
      if (!m || typeof m !== 'object') continue
      members[botId] = { sent: count(m.sent), waitMs: count(m.waitMs), failed: count(m.failed) }
    }
    days.push({ day: d.day, members })
  }
  const kept = prune(days, now)
  return kept.length ? kept : undefined
}

function prune(days: RoomUsageDay[], now: number): RoomUsageDay[] {
  const oldest = dayKey(now - (USAGE_KEEP_DAYS - 1) * 24 * 60 * 60 * 1000)
  return days.filter((d) => d.day >= oldest).sort((a, b) => a.day.localeCompare(b.day))
}

/** Add one member turn to today: `waitMs` = sent and answered; `failed` = the turn failed. */
export function recordUsage(
  usage: RoomUsageDay[] | undefined, botId: string, turn: { waitMs: number } | 'failed', now = Date.now()
): RoomUsageDay[] {
  const today = dayKey(now)
  const days = prune([...(usage ?? [])], now)
  let day = days.find((d) => d.day === today)
  if (!day) {
    day = { day: today, members: {} }
    days.push(day)
  }
  const prev = day.members[botId] ?? { sent: 0, waitMs: 0, failed: 0 }
  const next = turn === 'failed'
    ? { ...prev, failed: prev.failed + 1 }
    : { ...prev, sent: prev.sent + 1, waitMs: prev.waitMs + Math.max(0, Math.round(turn.waitMs)) }
  return days.map((d) => d.day === today ? { day: today, members: { ...d.members, [botId]: next } } : d)
}

export interface UsageTotals { sent: number; failed: number; avgWaitMs?: number }

function totals(members: MemberUsage[]): UsageTotals {
  const sent = members.reduce((n, m) => n + m.sent, 0)
  const wait = members.reduce((n, m) => n + m.waitMs, 0)
  return { sent, failed: members.reduce((n, m) => n + m.failed, 0), avgWaitMs: sent ? wait / sent : undefined }
}

export function todayUsage(usage: RoomUsageDay[] | undefined, now = Date.now()): Record<string, MemberUsage> {
  return usage?.find((d) => d.day === dayKey(now))?.members ?? {}
}

export function todayTotals(usage: RoomUsageDay[] | undefined, now = Date.now()): UsageTotals {
  return totals(Object.values(todayUsage(usage, now)))
}

export function memberTotals(m: MemberUsage | undefined): UsageTotals {
  return totals(m ? [m] : [])
}

/** Has the room used up its 本群每天 budget today? */
export function dailyCapReached(room: { dailyCap?: number; usage?: RoomUsageDay[] }, now = Date.now()): boolean {
  return room.dailyCap !== undefined && todayTotals(room.usage, now).sent >= room.dailyCap
}

/** Has this round run past 单轮最长? */
export function roundMinutesReached(room: { roundMinutes?: number }, startedAt: number, now = Date.now()): boolean {
  return room.roundMinutes !== undefined && now - startedAt >= room.roundMinutes * 60_000
}

/** 「41 秒」「1 分 12 秒」. */
export function formatWait(ms: number | undefined): string {
  if (ms === undefined) return '—'
  const s = Math.round(ms / 1000)
  if (s < 60) return desktopCopy('{0} 秒', '{0}s', [s])
  const rest = s % 60
  return rest
    ? desktopCopy('{0} 分 {1} 秒', '{0}m {1}s', [Math.floor(s / 60), rest])
    : desktopCopy('{0} 分', '{0}m', [Math.floor(s / 60)])
}

/** The summary line: 「今天 38 条 · 平均等待 41 秒 · 失败 2」. */
export function usageLine(t: UsageTotals): string {
  if (!t.sent && !t.failed) return desktopCopy('今天还没有发出', 'Nothing sent today')
  const parts = [desktopCopy('今天 {0} 条', '{0} today', [t.sent])]
  if (t.avgWaitMs !== undefined) parts.push(desktopCopy('平均等待 {0}', 'avg wait {0}', [formatWait(t.avgWaitMs)]))
  parts.push(desktopCopy('失败 {0}', '{0} failed', [t.failed]))
  return parts.join(' · ')
}
