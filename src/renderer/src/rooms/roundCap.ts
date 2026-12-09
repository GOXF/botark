import { desktopCopy } from '@/lib/desktopCopy'
import { MAX_ROOM_LIMIT, type RoomMessage } from './model'
import { DAILY_CAP_MAX, ROUND_MINUTES_MAX } from './usage'

/**
 * GOXF #69: the card shown when members' bot-to-bot auto chat reaches the room's limit.
 * It replaces the old error line; its id ties the buttons to the round that stopped,
 * so a card from an earlier round can't restart anything.
 */
export interface RoomRoundCap {
  /** This stop's id (pibot `roundLimitId`). */
  id: string
  /** GOXF #77: which limit stopped it. Missing = #69 自动来回上限; 'daily' = 本群每天; 'minutes' = 单轮最长. */
  kind?: 'daily' | 'minutes'
  /** The limit that was reached (pibot `expectedLimit`). */
  limit: number
  /** Names of the members still waiting to reply, in queue order. */
  waiting: string[]
  /** The last message in the room when the round stopped; the card sits under it. */
  afterId?: string
  /** Set once the room moved on (new message, new round, card used): buttons fold away. */
  expired?: boolean
}

/** Can this card still continue the round? Only while nothing new happened since it stopped. */
export function roundCapLive(
  cap: RoomRoundCap | undefined,
  messages: Pick<RoomMessage, 'id'>[],
  running: boolean
): boolean {
  if (!cap || cap.expired || running) return false
  return (messages.at(-1)?.id ?? undefined) === cap.afterId
}

/** The 「调高并继续」 stepper: one above the reached limit up to the max; none when already at the max. */
export function roundCapRaise(limit: number, kind?: RoomRoundCap['kind']): { min: number; max: number; initial: number } | undefined {
  const min = Math.max(1, Math.round(limit) + 1)
  // GOXF #77: budgets start the stepper a third higher (120 → 160 条, 20 → 27 分钟) instead of at the max.
  const max = kind === 'daily' ? DAILY_CAP_MAX : kind === 'minutes' ? ROUND_MINUTES_MAX : MAX_ROOM_LIMIT
  if (min > max) return undefined
  return { min, max, initial: kind ? Math.min(max, Math.max(min, Math.ceil(limit * 4 / 3))) : max }
}

/** GOXF #77: the card's first line for each kind of stop. */
export function roundCapText(cap: Pick<RoomRoundCap, 'kind' | 'limit'>): string {
  if (cap.kind === 'daily') return desktopCopy('本群今天已发出 {0} 条（每天上限），已停下。', 'This room sent {0} messages today (the daily limit) and stopped.', [cap.limit])
  if (cap.kind === 'minutes') return desktopCopy('这一轮已跑 {0} 分钟（单轮最长），已停下。', 'This round ran {0} minutes (the longest allowed) and stopped.', [cap.limit])
  return desktopCopy('成员之间已自动来回 {0} 次（上限），已停下。', 'Members went back and forth {0} times (the limit) and stopped.', [cap.limit])
}

/** 「成员之间自动来回 N / M 次」 above the composer, only while a round is counting. */
export function roundStripText(progress: { turn: number; limit: number } | undefined, speaker?: string): string | undefined {
  if (!progress || !speaker) return undefined
  return desktopCopy('成员之间自动来回 {0} / {1} 次 · @{2} 正在写', 'Auto exchanges between members {0} / {1} · @{2} is writing',
    [progress.turn, progress.limit, speaker])
}
