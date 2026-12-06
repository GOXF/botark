/**
 * GOXF #82 群聊代次：暂停 / 停止 / 新话题 / 撞轮数上限 / 关掉成员互相 @ 时作废旧接力。
 * 思路参考 BytePioneer-AI/codex-host（LGPL-3.0）的运行代次；代码为自写。
 *
 * 每个群一个运行时代次（只在内存里，不持久化，重启从 0 算）。每个派出去的成员回合记下派出时的代次；
 * 回复迟到回来时代次已变，回复照常写进群，但它里面的 @ / [HANDOFF] 不再派人，并在下面注明一句。
 */

/** Why the relay was cut; only for logs and tests, every reason bumps the same counter. */
export type RelayCut = 'stop' | 'pause' | 'topic' | 'cap' | 'mentions-off'

/** The gray line under a late reply whose handoffs were dropped. */
export const RELAY_DROPPED_NOTE = '已暂停/停止，未继续派人'

const generations = new Map<string, number>()

/** The room's current generation; a turn records this when it is sent. */
export function relayGeneration(roomId: string): number {
  return generations.get(roomId) ?? 0
}

/** Cut every relay already on its way in this room; returns the new generation. */
export function bumpRelayGeneration(roomId: string, _why?: RelayCut): number {
  const next = relayGeneration(roomId) + 1
  generations.set(roomId, next)
  return next
}

/** Did the room move on (stop, pause, new topic, limit, mentions off) since a turn was sent at `sentAt`? */
export function isRelayStale(roomId: string, sentAt: number): boolean {
  return relayGeneration(roomId) !== sentAt
}

/**
 * A reply came back for a turn sent at generation `sentAt` naming `targets`. While the generation is
 * unchanged the targets go on as before; otherwise nobody is sent anything and `note` is set when
 * there was someone to drop (the reply itself is still posted by the caller).
 */
export function relayTargets(roomId: string, sentAt: number, targets: readonly string[]): { targets: string[]; note?: string } {
  if (!isRelayStale(roomId, sentAt)) return { targets: [...targets] }
  return targets.length ? { targets: [], note: RELAY_DROPPED_NOTE } : { targets: [] }
}

/** Tests only: forget every room's generation. */
export function resetRelayGenerations(): void {
  generations.clear()
}
