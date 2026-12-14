import type { AttachmentMeta, MuseMediaPart, MuseOptionWidget, MuseRichWidget, MuseToolCall, PlatformId } from '@adapters/types'
import { createId } from '@shared/id'
import { isToolRequest } from './toolRequests'
import { attachmentLabel } from './roomAttachments'
import { mediaTags, type CarriedFile } from './roomFiles'
import type { RouteStep } from './roomCoordinator'
import { topicStartIndex, type SharedSkill } from './roomContext'
import type { RoomWorkflow, WorkflowStage } from './roomWorkflow'
import { budgetStart, memoryIndexBlock, omittedCount, visibleTo, type RoomMemory } from './roomMemory'
import type { FailureKind } from './failureKind'
import { isTransientReply } from './transientReply'
import { allowPromptLine, splitByAllow } from './handoffAllow'
import { splitByHourly, type CappedHandoff } from './hourlyCap'
import type { RoomUsageDay } from './usage'
import { TASK_RULE, assignerCheckSection, receiverTaskSection } from './taskContract'
import { QUIET_LINE } from './quietReply'

export interface RoomMember {
  botId: string
  accountId: string
  platform: PlatformId
  name: string
  agentId?: string
  sessionId?: string
  hermesSessionKey?: string
  cursor: number
  /** GOXF 群共享背景：这位成员已收到的背景指纹（roomContext.ts）。 */
  contextFingerprint?: string
  /** GOXF #84 换人接手：这个座位原来是谁；pack = 下一次发言还要带交接包，tag = 下一条回复标「接手」。 */
  takeover?: { fromBotId: string; fromName: string; pack?: boolean; tag?: boolean }
}

export function freshRoomSession(platform: PlatformId) {
  return {
    cursor: 0, sessionId: undefined,
    hermesSessionKey: platform === 'hermes' ? createId('hermes') : undefined
  }
}

export interface RoomReference {
  label: string
  text: string
  /** GOXF: the member whose message was quoted (引用), so it answers. */
  fromBotId?: string
}

export interface RoomMessage {
  id: string
  author: string
  text: string
  mediaSource?: Pick<RoomMember, 'accountId' | 'platform' | 'agentId' | 'sessionId'>
  references?: RoomReference[]
  /** Files pasted with a human message; sent to the member that answers it (if its platform takes them). Not persisted with their data. */
  attachments?: AttachmentMeta[]
  authorBotId?: string
  notice?: boolean
  /** GOXF #98: only courtesy (收到 / 好的谢谢 / 👍) to another member — shown as one grey line, kept out of prompts. */
  courtesy?: boolean
  final?: boolean
  handoffBotIds?: string[]
  /** GOXF #102: members this post @'d that the speaker's 可交给 list blocked — shown as one grey line. */
  handoffBlocked?: string[]
  /** GOXF 每人每小时上限：这条 @ 了但对方这一小时已到上限，没有送达；until = 几点恢复。 */
  handoffCapped?: CappedHandoff[]
  localOnly?: boolean
  /** GOXF 群记忆（roomMemory.ts）：只给这位成员看的查询结果，不进其他成员的提示词。 */
  privateTo?: string
  createdAt?: number
  /** Requirement handed over from another group's [FINAL]; points back to it. */
  handoff?: { roomId: string; messageId: string }
  /** GOXF: what the member's reply carried besides text (tool calls, files, pictures). */
  tools?: MuseToolCall[]
  media?: MuseMediaPart[]
  /** GOXF #83: files another group handed over with this requirement (roomFiles.ts). */
  carriedFiles?: CarriedFile[]
  /** GOXF #83: this notice is about files sent to the next member: 'sent' = as attachments, 'summary' = name/size/excerpt only. */
  fileNote?: 'sent' | 'summary'
  /** GOXF: option chips (with 自定义…) and rich cards the member's reply carried; see replyWidgets.ts. */
  widgets?: MuseOptionWidget[]
  richWidgets?: MuseRichWidget[]
  /** GOXF: an auto room chose this member by its name/description (roomRouting.ts). */
  routedTo?: { botId: string; name: string; words: string[] }
  /** GOXF「谁来答」: each hand-over for this message, in order (roomCoordinator.ts); one line each. */
  routes?: RouteStep[]
  /** GOXF: members that did not answer this human message, with why. */
  failures?: Array<{
    botId: string
    name: string
    error: string
    /** The platform took the message; only the reply is missing, so this is not "not delivered". */
    delivered?: boolean
    /** It went out but the platform never confirmed it: it may have arrived (roomDeliveryKind.ts). */
    uncertain?: boolean
    /** The 本轮… notice posted for this failure, removed with it. */
    noticeId?: string
    /** GOXF #66: why it failed (failureKind.ts); older messages have none. */
    kind?: FailureKind
  }>
  /** GOXF #84: 换人后这位 Bot 的第一条回复，名字后标「接手 某某」。 */
  takeoverOf?: string
  /** GOXF: the user's emoji reactions, kept locally. */
  reactions?: string[]
  /** GOXF 工作流：这条回复在并行 / 评审 / 接力里的阶段（roomWorkflow.ts）。 */
  stage?: WorkflowStage
  /** GOXF: a member's reply posted from another of its projects (not this room's session). */
  sourceConversationId?: string
  /** That project's title when it was posted. */
  sourceTitle?: string
}

/** GOXF #69: default and max of the bot-to-bot auto chat limit (new rooms and rooms saved without one). */
export const DEFAULT_ROOM_LIMIT = 20
export const MAX_ROOM_LIMIT = 30

export interface CollabRoom {
  /** GOXF #70: 'simple' = 简单派人 (@ / quote / else 总控); missing = score by expertise (old rooms). */
  routeMode?: 'simple' | 'score'
  id: string
  title: string
  pinned?: boolean
  members: RoomMember[]
  messages: RoomMessage[]
  mode: 'manual' | 'auto'
  limit: number
  brief: string
  /** Present on a native coordination room owned by this administrator. */
  coordinatorId?: string
  /** GOXF: 'room' = a group chat's own administrator (only this room's members, editable);
   *  absent = the global 管理员调度 room that mirrors every bot. */
  adminScope?: 'room'
  /** GOXF: which bots fill this room's 总控 / 备用总控 seats; absent = the global choice (prefs). */
  coordinatorPick?: { coordinatorId?: string; backupId?: string }
  slackParent?: string
  slackChannel?: string
  slackThread?: string
  finalId?: string
  createdAt?: number
  /** Room ids this requirement has passed through, origin first (shared by every room in it). */
  handoffChain?: string[]
  /** A handed-over requirement arrived and has not been opened yet. */
  handoffUnread?: boolean
  /** GOXF 群共享背景（roomContext.ts）：botId → 视角文字，如「安全审查」。 */
  memberRoles?: Record<string, string>
  /** GOXF #102 成员交接白名单：没有某人 = 不限制；[] = 不派活；[id] = 只交给这一位。 */
  handoffAllow?: Record<string, string[]>
  /** GOXF 每人每小时上限：没有 = 不限；N = 每位成员最近 60 分钟最多回 N 条（hourlyCap.ts）。 */
  hourlyCap?: number
  /** GOXF #77 本群每天最多发出 N 条：没有 = 不限（usage.ts）。 */
  dailyCap?: number
  /** GOXF #77 单轮最长 T 分钟：没有 = 不限。 */
  roundMinutes?: number
  /** GOXF #77 每天每位成员发出 / 等待 / 失败，只在本机，保留 30 天。 */
  usage?: RoomUsageDay[]
  sharedSkills?: SharedSkill[]
  /** 群背景文字，上限 8000 字。 */
  sharedContext?: string
  /** 「新话题」分界消息的 id；提示词只带它之后的消息。 */
  topicStartId?: string
  /** GOXF 协作工作流；缺省 = 'default'（现有调度不变）。 */
  workflow?: RoomWorkflow
  /** GOXF 接力模式最多几跳（1–3），缺省 2。 */
  relayHops?: number
  /** GOXF 群记忆（roomMemory.ts）：状态卡、决定记录；成员按需用 room_memory.* 查。 */
  memory?: RoomMemory
}

/** GOXF: the global 管理员调度 room (mirrors every bot); a group chat's own administrator is not. */
export function isGlobalAdmin(room: Pick<CollabRoom, 'coordinatorId' | 'adminScope'>): boolean {
  return Boolean(room.coordinatorId) && room.adminScope !== 'room'
}

export function normalizeMentionName(name: string): string {
  return name.normalize('NFC').replace(/[\p{Zs}\t]+/gu, ' ').replace(/ *[·•・] */g, '·').trim().toLowerCase()
}

const horizontalSpace = '[\\p{Zs}\\t]'
export const mentionStartPattern = String.raw`(?:(?<![\p{Script=Latin}\p{M}\p{N}_.+@＠-])|(?<=(?<![\p{Script=Latin}\p{N}_])__))[@＠]`
const ignoredMentionText = new RegExp([
  // Fenced blocks (including unclosed blocks), blockquotes, and inline backtick spans.
  /^[\p{Zs}\t]*(?<fence>(?<fenceChar>`|~)\k<fenceChar>{2,})[^\r\n]*\r?\n[\s\S]*?(?:^[\p{Zs}\t]*\k<fence>\k<fenceChar>*[\p{Zs}\t]*\r?$|(?![\s\S]))/u.source,
  String.raw`^[\p{Zs}\t]*>[^\n]*`,
  /(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`)/u.source,
  // Markdown link destinations, absolute URLs, and slash-prefixed paths.
  String.raw`(?<=\]\()[^)\r\n]+`,
  /(?:\b(?:[a-z][a-z\d+.-]*:\/\/|www\.|(?:[a-z\d-]+\.)+[a-z]{2,}(?=[/#?]))|\/)[^\s<>"'`()\[\]，。！？；、：]+/u.source
].join('|'), 'gimu')

function mentionNamePattern(name: string): string {
  return name.split(/([ ·])/).map((part) => {
    if (part === ' ') return `${horizontalSpace}+`
    if (part === '·') return `${horizontalSpace}*[·•・]${horizontalSpace}*`
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }).join('')
}

export interface MentionSegment {
  text: string
  member?: RoomMember
}

interface CompiledMentionRoster {
  botIds: string[]
  names: string[]
  byName: Map<string, RoomMember>
  matcher?: RegExp
}

const MAX_COMPILED_MENTION_ROSTERS = 32
const compiledMentionMatchers = new Map<string, RegExp | undefined>()
let lastMentionRoster: CompiledMentionRoster | undefined

function compileMentionRoster(members: ReadonlyArray<RoomMember>): CompiledMentionRoster {
  if (
    lastMentionRoster &&
    lastMentionRoster.botIds.length === members.length &&
    lastMentionRoster.botIds.every((id, i) => id === members[i]!.botId && lastMentionRoster!.names[i] === members[i]!.name)
  ) {
    return lastMentionRoster
  }

  const byName = new Map<string, RoomMember>()
  let signature = ''
  for (let i = 0; i < members.length; i++) {
    const member = members[i]!
    const name = normalizeMentionName(member.name)
    if (name && !byName.has(name)) byName.set(name, member)
    signature += `${member.botId.length}:${member.botId}${member.name.length}:${member.name};`
  }

  let matcher: RegExp | undefined
  if (byName.size > 0) {
    if (compiledMentionMatchers.has(signature)) {
      matcher = compiledMentionMatchers.get(signature)
    } else {
      const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(mentionNamePattern)
      // Allow Markdown's double underscores at either boundary while excluding word and domain suffixes.
      const after = String.raw`(?![\p{Script=Latin}\p{M}\p{N}]|_(?!_(?![\p{Script=Latin}\p{N}_]))|[.-][\p{L}\p{N}_]|${horizontalSpace}*[·•・]${horizontalSpace}*[\p{L}\p{N}])`
      matcher = new RegExp(`${mentionStartPattern}(${names.join('|')})${after}`, 'giu')
      if (compiledMentionMatchers.size >= MAX_COMPILED_MENTION_ROSTERS) {
        const oldest = compiledMentionMatchers.keys().next().value
        if (oldest !== undefined) compiledMentionMatchers.delete(oldest)
      }
      compiledMentionMatchers.set(signature, matcher)
    }
  }

  const compiled: CompiledMentionRoster = {
    botIds: members.map((m) => m.botId),
    names: members.map((m) => m.name),
    byName,
    matcher
  }
  lastMentionRoster = compiled
  return compiled
}

export function splitMentionSegments(
  text: string,
  members: ReadonlyArray<RoomMember>
): MentionSegment[] {
  if (!text || !members.length || !/[@＠]/u.test(text)) return text ? [{ text }] : []
  const { byName, matcher } = compileMentionRoster(members)
  if (!matcher) return [{ text }]

  const normalized = text.normalize('NFC')
  // Only decomposed text needs an offset map to preserve the original spelling in the segments.
  const offsets = normalized === text ? undefined : new Map<number, number>()
  if (offsets) {
    let offset = 0
    for (const { index, segment } of new Intl.Segmenter().segment(text)) {
      offsets.set(offset, index)
      offset += segment.normalize('NFC').length
    }
    offsets.set(offset, text.length)
  }
  const ignored = normalized.matchAll(ignoredMentionText)
  let excluded = ignored.next().value

  const segments: MentionSegment[] = []
  let cursor = 0
  for (const match of normalized.matchAll(matcher)) {
    const end = match.index + match[0].length
    while (excluded && excluded.index + excluded[0].length <= match.index) excluded = ignored.next().value
    if (excluded && end > excluded.index) continue
    const member = byName.get(normalizeMentionName(match[1]!))
    if (!member) continue
    const startOriginal = offsets?.get(match.index) ?? match.index
    const endOriginal = offsets?.get(end) ?? end
    if (startOriginal > cursor) segments.push({ text: text.slice(cursor, startOriginal) })
    segments.push({ text: text.slice(startOriginal, endOriginal), member })
    cursor = endOriginal
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) })
  }
  return segments
}

export function mentions(text: string, members: ReadonlyArray<RoomMember>): RoomMember[] {
  const seen = new Set<string>()
  const result: RoomMember[] = []
  for (const seg of splitMentionSegments(text, members)) {
    if (!seg.member) continue
    const key = seg.member.botId || seg.member.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(seg.member)
  }
  return result
}

function explicitHandoff(text: string): { botIds: string[]; text: string } | undefined {
  const reply = text.trimStart()
  const header = /^\[HANDOFF\][\p{Zs}\t]*(\[[^\r\n]*\])[\p{Zs}\t]*(?:\r?\n|$)/iu.exec(reply)
  if (!header) return
  try {
    const botIds: unknown = JSON.parse(header[1]!)
    if (Array.isArray(botIds) && botIds.every((id): id is string => typeof id === 'string' && Boolean(id))) {
      return { botIds: [...new Set(botIds)], text: reply.slice(header[0].length).trimStart() }
    }
  } catch {
    // An invalid header is ordinary message text.
  }
}

const handoffRequest = /^(?:在吗|在不在|回一声|回一下|说话|回复|回答|测试|看看|请|帮忙|处理|核实|检查|确认|审阅|评估|麻烦|能否|可否|能不能|(?:你|您)(?:在吗|在不在|能否|能不能|可以|方便)|\b(?:please|reply|review|check|could you|can you|would you)\b)/iu
const relayedHandoffRequest = /^用户(?:在问|叫|让|请|想让|想知道)(?:你|您).*?(?:在不在|在吗|回一声|回一下|说话|回复|回答)/u
const thanksOrCourtesy = /^(?:感谢|多谢|谢谢|thanks\b|thank you\b|请(?:查收|知悉|参考)|please\s+(?:see|find|note)\s+(?!if\b|whether\b))/iu
const completedWork = /^(?:[^，,？?]*(?:已完成|已通过|已确认|完毕|(?:结果|结论|报告)(?:如下|显示|表明)|\b(?:is|are|was|were)\s+(?:now\s+)?(?:complete|finished|attached)\b)|(?:确认|核实|审阅|检查|评估|测试)(?:了|完了|(?:结果|结论|报告)?\s*[:：]))/iu

function directHandoff(text: string, members: ReadonlyArray<RoomMember>): RoomMember | undefined {
  const paragraph = text
    .replace(/^(?:[\p{Zs}\t]*>[^\n]*(?:\n|$)|[\p{Zs}\t]*\r?\n)+/u, '')
    .split(/\r?\n(?=[\p{Zs}\t]*(?:\r?\n|>))/u, 1)[0]!.trimStart()
  const segments = splitMentionSegments(paragraph, members)
  const opening = segments[0]?.text
  const formatted = opening === '**' || opening === '__'
  const address = segments[formatted ? 1 : 0]
  if (!address?.member) return
  const remainder = paragraph.slice(address.text.length + (formatted ? 2 : 0))
  if (formatted && !remainder.startsWith(opening)) return
  const callout = (formatted ? remainder.slice(2) : remainder).replace(/^[\s,:，：、]+/u, '')
  const firstSentence = callout.split(/[。！!；;]|\.(?:\s|$)/u, 1)[0]!

  // Match the request at the start of the address. Words about work completed later in
  // the paragraph should not turn a deliverable (or a thank-you) into another turn.
  if (thanksOrCourtesy.test(firstSentence) || completedWork.test(firstSentence)) return
  if (handoffRequest.test(firstSentence) || relayedHandoffRequest.test(firstSentence) ||
    /[?？](?:\s|$)/u.test(firstSentence)) {
    return address.member
  }
}

type RoomReply =
  | { kind: 'tool'; text: string }
  | { kind: 'final'; text: string }
  | { kind: 'post'; text: string; botIds: string[]; blocked?: string[]; capped?: CappedHandoff[] }

export function classifyRoomReply(reply: string, speakerId: string, roster: RoomMember[], room: CollabRoom, hasMedia = false, asCoordinator = false): RoomReply {
  if (isToolRequest(reply)) return { kind: 'tool', text: reply }
  const isCoordinator = speakerId === room.coordinatorId
  // GOXF: the app-wide 总控 seat may assign members in any room mode.
  const canDelegate = isCoordinator || asCoordinator || (!room.coordinatorId && room.mode === 'auto')
  const handoff = explicitHandoff(reply)
  let text = handoff?.text ?? reply

  if ((!room.coordinatorId || isCoordinator) && isFinal(reply)) {
    const body = stripFinalPrefix(reply)
    if (!body.trim() && !hasMedia) return { kind: 'post', text: body, botIds: [] }
    const target = canDelegate ? directHandoff(body, roster) : undefined
    const limited = !isCoordinator && !asCoordinator
    if (!target || target.botId === speakerId || !room.members.some((m) => m.botId === target.botId) ||
      (limited && splitByAllow(room, speakerId, [target.botId]).blocked.length)) {
      return { kind: 'final', text: reply }
    }
    text = body
  }

  if (room.coordinatorId && !isCoordinator) return { kind: 'post', text, botIds: [room.coordinatorId] }
  if (!canDelegate) return { kind: 'post', text, botIds: [] }
  const named = handoff
    ? handoff.botIds.filter((id) => roster.some((m) => m.botId === id))
    : mentions(text, roster).map((m) => m.botId)
  // GOXF #102：名单外的人不送达；总控座位、群管理员不受限。
  if (isCoordinator || asCoordinator) return { kind: 'post', text, botIds: named }
  const { allowed, blocked } = splitByAllow(room, speakerId, named)
  // GOXF 每人每小时上限：对方这一小时已到上限，先不送。
  const { allowed: open, capped } = splitByHourly(room, allowed)
  return { kind: 'post', text, botIds: open, ...(blocked.length ? { blocked } : {}), ...(capped.length ? { capped } : {}) }
}

function messageWithReferences(message: RoomMessage, text = message.text): string {
  return [
    text,
    ...(message.attachments ?? []).map(attachmentLabel),
    // GOXF #83: other members at least know a file exists (「[文件：a.html（来自 @Hark）]」).
    ...mediaTags(message),
    ...(message.references ?? []).map((ref) => `[Reference: ${ref.label}]\n${ref.text}`)
  ].join('\n\n')
}

export function isHumanRoomMessage(message: RoomMessage): boolean {
  return !message.authorBotId && (message.author === 'User' || message.author.startsWith('Slack ') || Boolean(message.handoff))
}

// GOXF #61: the notice also has an uncertain form; one wording lives in roomDeliveryKind.ts.
export { roomFailureNotice } from './roomDeliveryKind'

const ROOM_NOTICE_SUFFIXES = [
  ' 已收到消息，本轮还没有回复。',
  ' 本轮未送达。',
  ' 本轮可能已送达，未确认。',
  ' received the message but hasn’t replied yet.',
  ' received the message but has not replied yet.'
] as const

export function roomNoticeMember(text: string, members: ReadonlyArray<RoomMember>): RoomMember | undefined {
  const trimmed = text.trim()
  if (!trimmed || !members.length) return undefined
  const byLength = [...members].sort((a, b) => b.name.length - a.name.length)
  for (const suffix of ROOM_NOTICE_SUFFIXES) {
    if (!trimmed.endsWith(suffix)) continue
    const name = normalizeMentionName(trimmed.slice(0, -suffix.length))
    const exact = byLength.find((m) => normalizeMentionName(m.name) === name)
    if (exact) return exact
  }
  const enPrefix = 'The message wasn’t delivered to '
  if (trimmed.startsWith(enPrefix) && trimmed.endsWith('.')) {
    const name = normalizeMentionName(trimmed.slice(enPrefix.length, -1))
    const exact = byLength.find((m) => normalizeMentionName(m.name) === name)
    if (exact) return exact
  }
  if (/^[@＠]/u.test(trimmed)) return mentions(trimmed, members)[0]
  for (const member of byLength) {
    if (trimmed.startsWith(`${member.name} `) || trimmed.startsWith(`${member.name}：`) || trimmed.startsWith(`${member.name}:`)) {
      return member
    }
  }
  return undefined
}

export function roomRecipient(room: CollabRoom, externalAudience?: string): string {
  return [room.title, room.members.map((m) => m.name).join(', '), externalAudience].filter(Boolean).join(' · ')
}

/**
 * Members whose platform refuses to run behind another application's tool
 * protocol. Hark's policy rejects a multi-agent room frame outright, so it
 * gets a plain assistant frame and accesses local workspaces via the hardened
 * workspace portal instead of `[TOOL]` instructions.
 */
export function refusesRoomFrame(platform: PlatformId): boolean {
  return platform === 'hark'
}

/** GOXF「谁来答」: the member answers as the app-wide 总控 / 备用总控 seat. */
export interface SeatTurn {
  seat: 'coordinator' | 'backup'
  /** Why the message came to the seat, in words (routeLineText). */
  why: string
  /** Each member's description by bot id, so the seat can choose whom to assign. */
  profiles?: Record<string, string>
}

/**
 * GOXF #70: the person @-ed several members in one message; each answers only its own part
 * (after w01fb0ss/pibot's mentionedRouting, Apache-2.0; own code).
 */
function sharedAsk(room: CollabRoom, member: RoomMember, trigger?: RoomMessage): string | undefined {
  if (!trigger || trigger.authorBotId || trigger.notice) return undefined
  const named = mentions(trigger.text, room.members)
  if (named.length < 2 || !named.some((m) => m.botId === member.botId)) return undefined
  return 'This message names several members at once. Answer only the part that is for you; do not hand it on to anyone else, and do not post a bare acknowledgement such as "got it".'
}

const everyoneMention = new RegExp(`${mentionStartPattern}(?:全体成员|全体|所有人|大家|all|everyone)(?![\\p{Script=Latin}\\p{N}_])`, 'iu')
const codeOrQuote = /```[\s\S]*?(?:```|$)|`[^`\n]*`|^[\p{Zs}\t]*>[^\n]*/gmu

/** 「@全体 / @所有人 / @all / @everyone」（代码和引用里的不算）。 */
export function mentionsEveryone(text: string): boolean {
  return everyoneMention.test(text.replace(codeOrQuote, ' '))
}

/** GOXF 静默：用户这条消息直接点了这位成员（@ 了他，或引用了他的消息）。 */
export function userAddressed(trigger: RoomMessage | undefined, member: Pick<RoomMember, 'botId'>, members: ReadonlyArray<RoomMember>): boolean {
  if (!trigger || !isHumanRoomMessage(trigger)) return false
  return mentions(trigger.text, members).some((m) => m.botId === member.botId) ||
    Boolean(trigger.references?.some((ref) => ref.fromBotId === member.botId))
}

/**
 * GOXF 静默：默认调度里这一轮能不能给「只回 [[NO_REPLY]]」这句。
 * 默认调度一律不给（2026-12-06 假平台 quiet-default 发现）：默认调度里 @所有人 并不分发给全体，
 * 只叫起一位成员；他若静默，整轮没人回答。真正分发给全体的是并行工作流，静默只在那里给
 * （roomWorkflowRun.ts 的 quietFor）。保留这个函数是为了调用处不变、将来默认调度支持广播时再放开。
 */
export function quietAllowed(_room: CollabRoom, _member: RoomMember, _trigger?: RoomMessage): boolean {
  return false
}

/** GOXF #102：提示词里只列名单里的人（总控不受限）。 */
function handoffRoster(room: CollabRoom, member: RoomMember, isCoordinator: boolean): RoomMember[] {
  if (isCoordinator) return room.members
  const { allowed } = splitByAllow(room, member.botId, room.members.map((m) => m.botId))
  const keep = new Set(allowed)
  return room.members.filter((m) => keep.has(m.botId) || m.botId === member.botId)
}

/**
 * Orca bots message a single personal Home chat via the CLI; injecting room
 * transcripts and `[TOOL]` instructions there would pollute the owner's Home
 * conversation, so Orca stays 1-1 only in this slice.
 */
export function supportsCollabRooms(platform: PlatformId): boolean {
  return platform !== 'orca'
}

export function turnPrompt(room: CollabRoom, member: RoomMember, trigger?: RoomMessage, seat?: SeatTurn): string {
  if (seat) return seatPrompt(room, member, trigger, seat)
  const isCoordinator = member.botId === room.coordinatorId
  const plainAssistant = refusesRoomFrame(member.platform) && !isCoordinator
  const formatPost = (message: RoomMessage) => {
    const text = plainAssistant && (message.authorBotId || message.final) && isFinal(message.text)
      ? stripFinalPrefix(message.text) : message.text
    return `[${message.author}] ${messageWithReferences(message, text)}`
  }
  const topicStart = topicStartIndex(room)
  const from = Math.max(member.cursor, topicStart)
  const start = budgetStart(room.messages, from, member.botId)
  const briefIndex = room.messages.findLastIndex(isHumanRoomMessage)
  const missedBrief = briefIndex >= Math.max(member.cursor, topicStart) && briefIndex < start ? room.messages[briefIndex] : undefined
  const brief = missedBrief ? messageWithReferences(missedBrief) : room.brief
  const recent = room.messages.slice(start).filter((m) => visibleTo(m, member.botId))
  const context = recent
    .filter((m) => !m.authorBotId || (!m.courtesy && !isToolRequest(m.text) && !isTransientReply(m.text)))
    .map(formatPost)
    .join('\n')
  const missedTrigger = trigger && trigger.id !== missedBrief?.id && !recent.some((m) => m.id === trigger.id) ? trigger : undefined
  // GOXF #101: 派给这一棒的任务块单独放最前面，不受上下文窗口裁剪；交回派活的人时附验收。
  const task = receiverTaskSection(trigger, member)
  if (plainAssistant) {
    return [
      task,
      'Please help with the user’s request using the discussion and references below.',
      `User request:\n${brief}`,
      missedTrigger && `Earlier message relevant to this request:\n${formatPost(missedTrigger)}`,
      context && `Recent discussion:\n${context}`
    ].filter(Boolean).join('\n\n')
  }

  const canDelegate = isCoordinator || (!room.coordinatorId && room.mode === 'auto')
  const memory = refusesRoomFrame(member.platform) ? '' : memoryIndexBlock(room, {
    freshSession: member.cursor === 0, omitted: omittedCount(room.messages, from, start, member.botId), total: room.messages.length
  })
  return [
    task,
    `Collaboration room: ${room.title}. You are @${member.name}.`,
    `Members: ${room.members.map((m) => '@' + m.name).join(', ')}.`,
    room.coordinatorId
      ? isCoordinator
        ? 'Coordinate the human brief and assign work as needed. Teammates’ replies come back to you.'
        : 'Answer the administrator’s request. Your reply returns to the administrator for review.'
      : canDelegate ? 'Review, revise and choose a writer as needed.' : 'Reply to the human brief.',
    SHORT_REPLY_RULE + CREDIT_RULE + COURTESY_RULE,
    canDelegate && (
      'To ask a teammate to speak next, use @ExactName in your request or put [HANDOFF] ["<botId>"] on the first line. ' +
      'Do not start with [FINAL] when handing off. [FINAL] immediately ends the round and prevents @mentions from being delivered. ' +
      `Bot IDs: ${handoffRoster(room, member, isCoordinator).map((m) => `@${m.name} = ${JSON.stringify(m.botId)}`).join(', ')}.`
    ),
    canDelegate && !isCoordinator && allowPromptLine(room, member.botId),
    canDelegate && TASK_RULE,
    (!room.coordinatorId || isCoordinator) &&
      'Use [FINAL] on its own first line only when no teammate needs to speak anymore and you are giving the final answer to the user.',
    `Human brief: ${brief}`,
    sharedAsk(room, member, trigger),
    quietAllowed(room, member, trigger) && QUIET_LINE,
    missedTrigger && `Message that assigned this turn: ${formatPost(missedTrigger)}`,
    canDelegate && assignerCheckSection(room, member, trigger),
    memory,
    context
  ].filter(Boolean).join('\n\n')
}

/**
 * GOXF 简短回复（从 #51 移来，写法 B：2026-12-01 在 Hark、Muse 上试过，都没拒绝、都先给结论）。
 * 每位普通成员每一轮都带；总控座位的提示词里已有同样意思的两句。
 */
export const SHORT_REPLY_RULE =
  '请像在群里聊天一样简短回复：第一句直接给结论，全文不超过 5 句；如果需要长内容（报告、代码、表格），只写结论，并注明「详见附件」。'
export const CREDIT_RULE = '别人做的事要点名是谁做的，不要说成是你做的。'
/** GOXF #98（Tigerose / Orca「禁止客套回信」）：普通成员和总控座位都带；plainAssistant 照 #97 不加。 */
export const COURTESY_RULE = '不要发只有「收到」「好的」「谢谢」这类没有内容的回复；也不要先发「我先查一下」这种进度说明，做完再一次性回复。'

/**
 * The 总控 seat's frame: plain Chinese, the same on every platform (no tool protocol here; the
 * workspace part is added by the caller per platform).
 */
function seatPrompt(room: CollabRoom, member: RoomMember, trigger: RoomMessage | undefined, seat: SeatTurn): string {
  const topicStart = topicStartIndex(room)
  const from = Math.max(member.cursor, topicStart)
  const start = budgetStart(room.messages, from, member.botId)
  const recent = room.messages.slice(start).filter((m) => visibleTo(m, member.botId) && (!m.authorBotId || (!m.courtesy && !isToolRequest(m.text) && !isTransientReply(m.text))))
  // Hark 等不认 [TOOL] 协议的平台不给查询说明（它们走工作区门户）。
  const memory = refusesRoomFrame(member.platform) ? '' : memoryIndexBlock(room, {
    freshSession: member.cursor === 0, omitted: omittedCount(room.messages, from, start, member.botId), total: room.messages.length
  })
  const brief = room.messages.slice(topicStart).findLast(isHumanRoomMessage)
  const others = room.members.filter((m) => m.botId !== member.botId)
  const roster = others.map((m) => {
    const about = seat.profiles?.[m.botId]?.replace(/\s+/g, ' ').trim().slice(0, 60)
    return about ? `@${m.name}（${about}）` : `@${m.name}`
  }).join('、')
  const triggerLine = trigger && !recent.some((m) => m.id === trigger.id) ? `交给你的消息：[${trigger.author}] ${messageWithReferences(trigger)}` : ''
  return [
    receiverTaskSection(trigger, member),
    `这是多人协作群「${room.title}」，你是${seat.seat === 'backup' ? '备用总控' : '总控'} @${member.name}。`,
    roster ? `群成员：${roster}。` : '群里暂时没有其他成员。',
    `这条消息交给你：${seat.why}。你可以自己直接回答；需要成员做事时，在回复里写「@成员名 + 要他做的事」派给他，可以派给几位。`,
    '别人做的事要点名是谁做的（例如「@成员名 已完成……」），不要说成是你自己做的。',
    '回答简短，先给结论。全部答完、不需要成员再发言时，第一行单独写 [FINAL]；派活时不要写 [FINAL]。',
    COURTESY_RULE,
    TASK_RULE,
    `用户的需求：${brief ? messageWithReferences(brief) : room.brief}`,
    triggerLine,
    assignerCheckSection(room, member, trigger),
    memory,
    recent.length ? `最近的群消息：\n${recent.map((m) => `[${m.author}] ${messageWithReferences(m)}`).join('\n')}` : ''
  ].filter(Boolean).join('\n\n')
}

export function isFinal(text: string): boolean {
  return /^\[FINAL\](?:\s|$)/i.test(text.trimStart())
}

export function stripFinalPrefix(text: string): string {
  return text.replace(/^\s*\[FINAL\]\s*/i, '')
}

export function roomMarkdown(room: CollabRoom, finalId = room.finalId): string {
  const final = room.messages.find((m) => m.id === finalId)
  return final
    ? `# ${room.title}\n\n${stripFinalPrefix(final.text)}\n`
    : `# ${room.title}\n\n${room.messages.map((m) => `## ${m.author}\n\n${messageWithReferences(m)}`).join('\n\n')}\n`
}
