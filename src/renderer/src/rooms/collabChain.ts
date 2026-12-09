import { isHumanRoomMessage, type RoomMember, type RoomMessage } from './model'

/**
 * GOXF #103 本轮协作链（方案 docs/plans/rooms/feat-rooms-collab-chain.md，效果图 v41-room-collab-chain）。
 * 从一条用户消息开始、到下一条用户消息之前，按顺序拼出每一棒；只用已有字段，不新存东西。
 */
export type HopState = 'done' | 'live' | 'queued' | 'failed' | 'courtesy'
export interface ChainHop { name: string; state: HopState; messageId?: string }
export type ChainItem = ChainHop | { fold: number; names: string[] }

export const HOP_TAG: Record<HopState, string | undefined> = { done: undefined, live: undefined, queued: '排队', failed: '失败', courtesy: '客套' }

export function collabChain(messages: ReadonlyArray<RoomMessage>, humanId: string, live: string[] = []): ChainHop[] {
  const start = messages.findIndex((m) => m.id === humanId)
  if (start < 0) return []
  const hops: ChainHop[] = []
  const failed = (m: RoomMessage) => m.failures?.forEach((f) => hops.push({ name: f.name, state: 'failed', messageId: m.id }))
  failed(messages[start]!)
  let i = start + 1
  for (; i < messages.length && !isHumanRoomMessage(messages[i]!); i++) {
    const m = messages[i]!
    if (m.authorBotId && !m.notice && !m.localOnly) {
      hops.push({ name: m.author, state: m.courtesy ? 'courtesy' : 'done', messageId: m.id })
    }
    failed(m)
  }
  // 这一轮已经被下一条用户消息接上：不再算进行中 / 排队。
  if (i < messages.length) return hops
  for (const name of live) hops.push({ name, state: 'live' })
  return hops
}

/** 还在等的人：最后一条成员消息点了、还没回、也不在写的。 */
export function queuedHops(messages: ReadonlyArray<RoomMessage>, humanId: string, members: ReadonlyArray<RoomMember>, live: string[]): ChainHop[] {
  const start = messages.findIndex((m) => m.id === humanId)
  if (start < 0) return []
  const rest = messages.slice(start + 1)
  if (rest.some(isHumanRoomMessage)) return []
  const lastIndex = rest.findLastIndex((m) => m.authorBotId && !m.notice && !m.localOnly)
  const last = rest[lastIndex]
  if (!last?.handoffBotIds?.length) return []
  const after = new Set(rest.slice(lastIndex + 1).map((m) => m.authorBotId).filter(Boolean))
  return last.handoffBotIds
    .filter((id) => !after.has(id))
    .map((id) => members.find((m) => m.botId === id)?.name)
    .filter((name): name is string => Boolean(name) && !live.includes(name!))
    .map((name) => ({ name, state: 'queued' as const }))
}

/** 放不下时留第一棒和最后三棒，中间折起来。 */
export function foldChain(hops: ChainHop[], max = 5): ChainItem[] {
  if (hops.length <= max) return hops
  const hidden = hops.slice(1, hops.length - 3)
  return [hops[0]!, { fold: hidden.length, names: hidden.map(hopLabel) }, ...hops.slice(-3)]
}

export function hopLabel(hop: ChainHop): string {
  const tag = HOP_TAG[hop.state]
  return tag ? `@${hop.name}（${tag}）` : `@${hop.name}`
}

/** 一轮结束后用户消息下的那行字。 */
export function chainSummary(hops: ChainHop[]): string {
  return `本轮 ${hops.length} 棒：${hops.map(hopLabel).join(' → ')}`
}
