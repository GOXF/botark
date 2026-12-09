/**
 * GOXF「谁来答」: who answers a group-chat message, and who takes over when that fails.
 *
 *   @某成员 / 引用某 Bot 的消息 → that member
 *   otherwise the name/description score (roomRouting.ts) picks one member
 *   nobody fits, several members are needed, the person @-named the 总控, or the picked member
 *   stalls or errors → the 总控 (answers itself or assigns members)
 *   the 总控 is out of quota or errors → the 备用总控 → the online member with the best score
 *
 * One 总控 and one 备用总控 for the whole app (prefs); a room may only choose which bots fill
 * those two seats. Platform-neutral: nothing here knows Hark, Muse or Grok.
 * Every hand-over is recorded as a RouteStep on the person's message and shown as one line.
 */
import type { RoomMember, RoomMessage, RoomReference } from './model'
import { mentions, normalizeMentionName } from './model'
import { rankResponders, type RouteProfile } from './roomRouting'
import { FAILURE_LABEL, classifyFailure, type FailureKind } from './failureKind'

export type RouteReason =
  /** The person @-named this member. */
  | 'mention'
  /** The person quoted this member's message. */
  | 'quote'
  /** Name / description score. */
  | 'score'
  /** To the 总控: no member clearly fits. */
  | 'no-pick'
  /** GOXF #70 简单派人: nobody was @-ed or quoted. */
  | 'unnamed'
  /** To the 总控: the message needs several members. */
  | 'multi'
  /** To the 总控: the person @-named the 总控. */
  | 'asked'
  /** To the 总控: the member that was answering stalled or errored. */
  | 'member-failed'
  /** The 总控 (or 备用) ran out of quota; the next seat takes over. */
  | 'quota'
  /** The 总控 (or 备用) errored; the next seat takes over. */
  | 'error'
  /** GOXF #66: the 总控 (or 备用) was rate limited / logged out / restricted; the next seat takes over. */
  | 'rate-limit'
  | 'auth'
  | 'restricted'
  /** GOXF 静默：成员看过了，只回了 [[NO_REPLY]]（quietReply.ts），没有发进群。 */
  | 'quiet'

export type RouteSeat = 'member' | 'coordinator' | 'backup'

export interface RouteStep {
  botId: string
  name: string
  /** Which seat answers: a plain member, the 总控 or the 备用总控. */
  seat: RouteSeat
  reason: RouteReason
  /** Matched words (score). */
  words?: string[]
  /** Who failed before this step (member-failed, quota, error). */
  from?: string
  /** The seat that failed (quota, error). */
  fromSeat?: RouteSeat
}

export interface CoordinatorSeats {
  coordinator?: RoomMember
  backup?: RoomMember
}

/** Room choice first, then the global one; the 备用 never equals the 总控. */
export function resolveSeatIds(
  global: { coordinatorId?: string; backupId?: string },
  room: { coordinatorPick?: { coordinatorId?: string; backupId?: string } },
  exists: (botId: string) => boolean
): { coordinatorId?: string; backupId?: string } {
  const pick = (id?: string) => (id && exists(id) ? id : undefined)
  const coordinatorId = pick(room.coordinatorPick?.coordinatorId) ?? pick(global.coordinatorId)
  const backup = pick(room.coordinatorPick?.backupId) ?? pick(global.backupId)
  const backupId = backup && backup !== coordinatorId ? backup : undefined
  return { coordinatorId: coordinatorId ?? backupId, backupId: coordinatorId ? backupId : undefined }
}

const ASK_COORDINATOR = /(?:^|[^\p{L}\p{N}_])[@＠](?:总控|總控|coordinator)(?![\p{L}\p{N}_])/iu
/** Words that ask several members at once (no @): always the 总控's. */
const MANY = /大家|各位|所有人|分工|分别|每个人|everyone|all of you|each of you/iu
/** GOXF #70: weaker words (「你们谁会…」「一起看看」); they only mean many when the score picked nobody. */
const MAYBE_MANY = /你们|一起|协作|配合/u

/** The member whose message the person quoted, if that member is in the room. */
export function quotedMember(references: RoomReference[] | undefined, members: ReadonlyArray<RoomMember>): RoomMember | undefined {
  for (const ref of references ?? []) {
    if (ref.fromBotId) {
      const byId = members.find((m) => m.botId === ref.fromBotId)
      if (byId) return byId
    }
    const label = /^引用 (.+?)(?:：| 的图片)/u.exec(ref.label)?.[1]
    if (!label) continue
    const byName = members.find((m) => normalizeMentionName(m.name) === normalizeMentionName(label))
    if (byName) return byName
  }
  return undefined
}

export type RouteDecision =
  | { kind: 'members'; members: RoomMember[]; step?: RouteStep }
  | { kind: 'coordinator'; reason: Extract<RouteReason, 'no-pick' | 'multi' | 'asked' | 'unnamed'> }
  | { kind: 'none' }

/**
 * Who answers a new message. `seats` are the bots that may fill the 总控 / 备用 seats (they
 * need not be room members); without a 总控 this is the old behaviour (no pick → first online).
 */
export function decideRoute(input: {
  text: string
  references?: RoomReference[]
  members: ReadonlyArray<RoomMember>
  /** Online members with their name/description, best first is not required. */
  profiles: RouteProfile[]
  lastBotId?: string
  auto: boolean
  seats: CoordinatorSeats
  /**
   * GOXF #70 简单派人: @ → the named; a quoted message → its author; anything else → the 总控
   * (no keyword score), so who answers is predictable.
   */
  simple?: boolean
}): RouteDecision {
  const { text, members, seats } = input
  const seatIds = new Set([seats.coordinator?.botId, seats.backup?.botId].filter(Boolean) as string[])
  const named = mentions(text, members)
  const hasCoordinator = Boolean(seats.coordinator)
  if (hasCoordinator) {
    const coordinatorNamed = named.some((m) => m.botId === seats.coordinator!.botId) ||
      (!named.length && (ASK_COORDINATOR.test(text) || mentions(text, [seats.coordinator!]).length > 0))
    if (coordinatorNamed) return { kind: 'coordinator', reason: 'asked' }
  }
  if (named.length) {
    return { kind: 'members', members: named, step: named.length === 1 ? memberStep(named[0]!, 'mention') : undefined }
  }
  const quoted = quotedMember(input.references, members)
  if (quoted) {
    if (hasCoordinator && quoted.botId === seats.coordinator!.botId) return { kind: 'coordinator', reason: 'asked' }
    return { kind: 'members', members: [quoted], step: memberStep(quoted, 'quote') }
  }
  if (!input.auto) return { kind: 'none' }
  if (input.simple) return hasCoordinator ? { kind: 'coordinator', reason: 'unnamed' } : { kind: 'none' }
  // The 总控 seats are not candidates for the score; they take what nobody else fits.
  const profiles = hasCoordinator ? input.profiles.filter((p) => !seatIds.has(p.member.botId)) : input.profiles
  const ranked = rankResponders(text, profiles, input.lastBotId)
  // A room with one member besides the 总控 seats: that member answers what is not for the 总控.
  const only = hasCoordinator && profiles.length === 1 && !MANY.test(text) ? ranked.ranked[0] : undefined
  const pick = ranked.pick ?? only
  if (pick) {
    if (hasCoordinator && MANY.test(text)) return { kind: 'coordinator', reason: 'multi' }
    const words = pick.words.filter((w) => w !== pick.member.name.trim())
    return { kind: 'members', members: [pick.member], step: { ...memberStep(pick.member, 'score'), words } }
  }
  if (!hasCoordinator) return { kind: 'none' }
  return { kind: 'coordinator', reason: ranked.contested || MANY.test(text) || MAYBE_MANY.test(text) ? 'multi' : 'no-pick' }
}

function memberStep(member: RoomMember, reason: RouteReason): RouteStep {
  return { botId: member.botId, name: member.name, seat: 'member', reason }
}

/** A platform's error that means the account is out of quota or rate limited (failureKind.ts). */
export function isQuotaError(detail: string): boolean {
  const kind = classifyFailure(detail)
  return kind === 'quota' || kind === 'rate-limit'
}

/** The route reason for a failed seat. */
export function failureReason(kind: FailureKind): RouteReason {
  return kind === 'quota' || kind === 'rate-limit' || kind === 'auth' || kind === 'restricted' ? kind : 'error'
}

/**
 * The next seat after `failed` failed: 总控 → 备用总控 → best-scored online member.
 * `tried` holds every bot that already failed this round.
 */
export function nextSeat(input: {
  failedSeat: Exclude<RouteSeat, 'member'>
  failed: RoomMember
  detail: string
  seats: CoordinatorSeats
  text: string
  profiles: RouteProfile[]
  lastBotId?: string
  tried: ReadonlySet<string>
  /** GOXF #66: the failure kind when the caller knows it (app errors are never guessed from text). */
  kind?: FailureKind
}): { member: RoomMember; step: RouteStep } | undefined {
  const reason = failureReason(input.kind ?? classifyFailure(input.detail))
  const base = { reason, from: input.failed.name, fromSeat: input.failedSeat }
  const backup = input.seats.backup
  if (input.failedSeat === 'coordinator' && backup && !input.tried.has(backup.botId)) {
    return { member: backup, step: { botId: backup.botId, name: backup.name, seat: 'backup', ...base } }
  }
  const seatIds = new Set([input.seats.coordinator?.botId, backup?.botId])
  const left = input.profiles.filter((p) => !seatIds.has(p.member.botId) && !input.tried.has(p.member.botId))
  const best = rankResponders(input.text, left, input.lastBotId).ranked[0]
  // GOXF #66: only a member whose name / description matched the message; a 0-score pick is a coin toss.
  if (!best || !best.words.length) return undefined
  return { member: best.member, step: { botId: best.member.botId, name: best.member.name, seat: 'member', ...base, words: best.words } }
}

function reasonLabel(reason: RouteReason): string {
  return reason === 'quota' || reason === 'rate-limit' || reason === 'auth' || reason === 'restricted' ? FAILURE_LABEL[reason] : FAILURE_LABEL.unknown
}

const SEAT_NAME: Record<RouteSeat, string> = { member: '', coordinator: '总控', backup: '备用总控' }

/** The line shown under the person's message for one step (Chinese; the UI keeps it short). */
export function routeLineText(step: RouteStep): string {
  // GOXF #70 (v39 效果图): 「由 X 回答 · 原因」「交给总控 X · 原因」, the name without @.
  const name = step.name
  const who = `@${step.name}`
  switch (step.reason) {
    case 'mention': return `由 ${name} 回答 · 你 @ 了 TA`
    case 'quote': return `由 ${name} 回答 · 你引用了 TA 的消息`
    case 'score': return step.words?.length ? `由 ${name} 回答 · 匹配「${step.words.join('、')}」` : `由 ${name} 回答 · 按专长自动选`
    case 'no-pick': return `交给总控 ${name} · 没人匹配`
    case 'unnamed': return `交给总控 ${name} · 没有指定成员`
    case 'multi': return `交给总控 ${name} · 需要多人协作`
    case 'asked': return `交给总控 ${name} · 你 @ 了总控`
    case 'member-failed': return `交给总控 ${name} · @${step.from} 没有答上`
    case 'quiet': return `${who} 没有补充`
    case 'quota':
    case 'rate-limit':
    case 'auth':
    case 'restricted':
    case 'error': {
      const why = reasonLabel(step.reason)
      const failed = `${SEAT_NAME[step.fromSeat ?? 'coordinator'] || '成员'} @${step.from} ${why}`
      return step.seat === 'backup' ? `${failed}，改由备用总控 ${who}` : `${failed}，改由打分最高的在线成员 ${who}`
    }
  }
}

/** Why a seat got the message, for the 总控's own prompt. */
export function routeWhy(step: RouteStep): string {
  switch (step.reason) {
    case 'no-pick': return '没有选出合适的成员'
    case 'unnamed': return '用户没有指定成员'
    case 'multi': return '这件事需要多位成员'
    case 'asked': return '用户点名找总控'
    case 'member-failed': return `@${step.from} 没有答上，需要你接手`
    case 'quota':
    case 'rate-limit':
    case 'auth':
    case 'restricted':
    case 'error': return `@${step.from} ${reasonLabel(step.reason)}，由你接手`
    default: return '由你来答'
  }
}

/** The steps to show for a message: the new list, or the #48 single pick on older messages. */
export function messageRouteSteps(message: Pick<RoomMessage, 'routes' | 'routedTo'>): RouteStep[] {
  if (message.routes?.length) return message.routes
  const old = message.routedTo
  return old ? [{ botId: old.botId, name: old.name, seat: 'member', reason: 'score', words: old.words.filter((w) => w !== old.name.trim()) }] : []
}
