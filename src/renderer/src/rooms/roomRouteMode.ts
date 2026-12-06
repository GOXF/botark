/**
 * GOXF #70「派人方式」: how a group chat picks who answers when nobody is told.
 * - simple 简单派人: @ → the named; quoted message → its author; anything else → the 总控.
 * - score 按专长自动选: the name/description score (roomRouting.ts).
 * New rooms start on simple (addRoom); a room without the field is an older one and keeps score.
 */
import { useBotStore } from '@/store/botStore'
import type { CollabRoom } from './model'

export type RouteMode = NonNullable<CollabRoom['routeMode']>

export const ROUTE_MODE_OPTIONS: ReadonlyArray<{ value: RouteMode; label: string }> = [
  { value: 'simple', label: '简单派人' },
  { value: 'score', label: '按专长自动选' }
]

export const NO_BRIEF_HINT = '还没写简介，自动选人时很难选中 TA。'

/** The room's mode; missing = an older room, which keeps the score. */
export function routeModeOf(room: Pick<CollabRoom, 'routeMode'>): RouteMode {
  return room.routeMode === 'simple' ? 'simple' : 'score'
}

/** The line under the 派人方式 control. */
export function routeModeHint(
  mode: RouteMode,
  ctx: { groupAdmin: boolean; manual: boolean; hasCoordinator: boolean }
): string {
  if (ctx.groupAdmin) return '已设群管理员：消息先交给管理员分派，派人方式暂不生效。'
  if (ctx.manual) return '手动 @ 只按 @ 和引用派人，派人方式暂不生效。改回「自主接力」后可选。'
  const rest = ctx.hasCoordinator ? '都没有就交给总控。' : '都没有就由第一位在线成员回答（没设总控）。'
  if (mode === 'simple') return `@ 谁就谁答；引用谁的消息就谁答；${rest}`
  return ctx.hasCoordinator
    ? '没 @ 人时，按成员的名字和简介挑最合适的一位；挑不出就交给总控。'
    : '没 @ 人时，按成员的名字和简介挑最合适的一位；挑不出就由第一位在线成员回答。'
}

/** Whether to show the「还没写简介」hint under a member: only for 按专长, only when the bot has no description. */
export function needsBrief(room: CollabRoom, description: string | undefined): boolean {
  return routeModeOf(room) === 'score' && !description?.trim()
}

/** Writes a bot's description (the 简介 the score reads). Kept here so botStore.ts stays as upstream. */
export function setBotBrief(botId: string, text: string) {
  const description = text.trim()
  useBotStore.setState((s) => ({ bots: s.bots.map((b) => (b.id === botId ? { ...b, description } : b)) }))
}
