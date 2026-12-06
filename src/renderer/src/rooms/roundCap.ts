import { desktopCopy } from '@/lib/desktopCopy'
import { MAX_ROOM_LIMIT, type RoomMessage } from './model'

/**
 * GOXF #69: the card shown when members' bot-to-bot auto chat reaches the room's limit.
 * It replaces the old error line; its id ties the buttons to the round that stopped,
 * so a card from an earlier round can't restart anything.
 */
export interface RoomRoundCap {
  /** This stop's id (pibot `roundLimitId`). */
  id: string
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
export function roundCapRaise(limit: number): { min: number; max: number; initial: number } | undefined {
  const min = Math.max(1, Math.round(limit) + 1)
  if (min > MAX_ROOM_LIMIT) return undefined
  return { min, max: MAX_ROOM_LIMIT, initial: MAX_ROOM_LIMIT }
}

/** 「成员之间自动来回 N / M 次」 above the composer, only while a round is counting. */
export function roundStripText(progress: { turn: number; limit: number } | undefined, speaker?: string): string | undefined {
  if (!progress || !speaker) return undefined
  return desktopCopy('成员之间自动来回 {0} / {1} 次 · @{2} 正在写', 'Auto exchanges between members {0} / {1} · @{2} is writing',
    [progress.turn, progress.limit, speaker])
}
