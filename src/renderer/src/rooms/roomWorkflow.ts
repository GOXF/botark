import type { AttachmentMeta, PlatformId } from '@adapters/types'
import { mentionStartPattern, mentions, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import { attachmentLabel, sendableAttachments } from './roomAttachments'

/**
 * GOXF 群聊协作工作流（纯函数，不依赖 zustand / IPC）。
 * - default：现有调度（串行队列、总控、@ 接力），本文件不参与。
 * - parallel：@全体 或不 @ 时，所有在线成员同时独立回复。
 * - review：按成员顺序 初稿 → 审阅 → 定稿。
 * - relay：成员回复里 @ 别人就接力，每跳最多 2 人、最多 N 跳，走过的人不再点。
 */
export type RoomWorkflow = 'default' | 'parallel' | 'review' | 'relay'
export const ROOM_WORKFLOWS: readonly RoomWorkflow[] = ['default', 'parallel', 'review', 'relay']

export const WORKFLOW_LABELS: Record<RoomWorkflow, string> = {
  default: '默认', parallel: '并行', review: '评审', relay: '接力'
}

/** 阶段标签，存在成员回复上（RoomMessage.stage），消息流显示「初稿 / 审阅 / 定稿 / 接力 #1 / 并行」。 */
export interface WorkflowStage {
  kind: 'parallel' | 'draft' | 'review' | 'final' | 'relay' | 'repair' | 'recheck'
  /** review：第几阶段（从 1 起）；relay：第几跳（0 = 用户点名的第一棒）；repair / recheck：所属审阅阶段。 */
  index: number
  /** GOXF #76 repair / recheck：这一段的第几次返工（从 1 起）。 */
  attempt?: number
  /** 气泡下一行的说明：前稿走附件 / 被截断、接力只收到前 600 字。 */
  note?: string
}

export const RELAY_HOPS_DEFAULT = 2
export const RELAY_HOPS_MAX = 3
export const RELAY_PER_HOP = 2
export const RELAY_EXCERPT = 600
export const REVIEW_ATTACH_OVER = 1200
export const REVIEW_INLINE_MAX = 4500

/** 持久化读回：未知值一律当 default（向后兼容旧数据）。 */
export function storedWorkflow(value: unknown): RoomWorkflow | undefined {
  return typeof value === 'string' && (ROOM_WORKFLOWS as readonly string[]).includes(value) && value !== 'default'
    ? (value as RoomWorkflow) : undefined
}

export function clampRelayHops(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.max(1, Math.min(RELAY_HOPS_MAX, Math.round(value)))
}

export function workflowOf(room: Pick<CollabRoom, 'workflow'>): RoomWorkflow {
  return storedWorkflow(room.workflow) ?? 'default'
}

export function stageLabel(stage: WorkflowStage): string {
  switch (stage.kind) {
    case 'draft': return '初稿'
    case 'review': return `审阅 #${Math.max(1, stage.index - 1)}`
    case 'final': return '定稿'
    case 'relay': return stage.index ? `接力 #${stage.index}` : '接力起点'
    case 'repair': return `返工 #${Math.max(1, stage.index - 1)}·第 ${stage.attempt ?? 1} 次`
    case 'recheck': return `复验 #${Math.max(1, stage.index - 1)}·第 ${stage.attempt ?? 1} 次`
    default: return '并行'
  }
}

// ── @全体 ─────────────────────────────────────────────

const everyone = new RegExp(`${mentionStartPattern}(?:全体成员|全体|所有人|大家|all|everyone)(?![\\p{Script=Latin}\\p{N}_])`, 'iu')
const codeOrQuote = /```[\s\S]*?(?:```|$)|`[^`\n]*`|^[\p{Zs}\t]*>[^\n]*/gmu

/** 「@全体 / @所有人 / @all / @everyone」（代码和引用里的不算）。 */
export function mentionsEveryone(text: string): boolean {
  return everyone.test(text.replace(codeOrQuote, ' '))
}

// ── 目标选择 ─────────────────────────────────────────

/** 在线成员；一个都不在线时退回全体（发送时会尝试重连，失败记入 failures）。 */
export function onlineMembers(members: RoomMember[], isOnline: (m: RoomMember) => boolean): RoomMember[] {
  const online = members.filter(isOnline)
  return online.length ? online : [...members]
}

/** 并行：@全体 或无 @ → 所有在线成员；@ 了具体成员 → 只发给被 @ 的人（仍并行）。 */
export function parallelTargets(text: string, members: RoomMember[], isOnline: (m: RoomMember) => boolean): RoomMember[] {
  const named = mentionsEveryone(text) ? [] : mentions(text, members)
  return named.length ? named : onlineMembers(members, isOnline)
}

/**
 * 同一账号（turnLockKey 相同）的成员不能同时发：分成若干批，同批内的人账号互不相同，
 * 批与批之间串行。顺序保持成员原顺序。
 */
export function lockBatches<T>(items: T[], keyOf: (item: T) => string): T[][] {
  const batches: T[][] = []
  for (const item of items) {
    const key = keyOf(item)
    const batch = batches.find((b) => !b.some((x) => keyOf(x) === key))
    if (batch) batch.push(item)
    else batches.push([item])
  }
  return batches
}

/** 评审顺序：在线成员按群成员顺序。 */
export function reviewOrder(members: RoomMember[], isOnline: (m: RoomMember) => boolean): RoomMember[] {
  return onlineMembers(members, isOnline)
}

/** 第 position 位（0 起）在 total 人里的阶段。 */
export function reviewStageAt(position: number, total: number): WorkflowStage {
  if (position === 0) return { kind: total <= 1 ? 'final' : 'draft', index: 1 }
  return { kind: position === total - 1 ? 'final' : 'review', index: position + 1 }
}

/** 接力起点：用户 @ 了谁就谁（最多 2 人）；没 @ 就第一个在线成员。 */
export function relayStart(text: string, members: RoomMember[], isOnline: (m: RoomMember) => boolean): RoomMember[] {
  const named = mentions(text, members).slice(0, RELAY_PER_HOP)
  if (named.length) return named
  const first = onlineMembers(members, isOnline)[0]
  return first ? [first] : []
}

export interface RelayReply { botId: string; name: string; text: string }
export interface RelayTarget { member: RoomMember; from: RelayReply; excerpt: string }

/**
 * 下一跳：本跳各回复里 @ 到的人，去掉自己、走过的人（visited），每跳最多 RELAY_PER_HOP 人；
 * 已到 maxHops 跳就不再接力。每人只拿到点他那条回复的前 RELAY_EXCERPT 字。
 */
export function relayNext(
  replies: RelayReply[], roster: RoomMember[], visited: ReadonlySet<string>, hop: number, maxHops: number
): RelayTarget[] {
  if (hop >= maxHops) return []
  const picked = new Set<string>()
  const targets: RelayTarget[] = []
  for (const reply of replies) {
    for (const member of mentions(reply.text, roster)) {
      if (targets.length >= RELAY_PER_HOP) return targets
      if (member.botId === reply.botId || visited.has(member.botId) || picked.has(member.botId)) continue
      picked.add(member.botId)
      targets.push({ member, from: reply, excerpt: clip(reply.text, RELAY_EXCERPT) })
    }
  }
  return targets
}

// ── 文本工具 ─────────────────────────────────────────

/** 按字符（含中文、emoji）截断，超出时加省略号。 */
export function clip(text: string, max: number): string {
  const chars = [...text]
  return chars.length > max ? chars.slice(0, max).join('') + '…' : text
}

export const charCount = (text: string) => [...text].length

function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

export interface ReviewMaterial {
  /** 写进提示词的那段（全文、附件说明，或截断稿）。 */
  inline: string
  attachments: AttachmentMeta[]
  truncated: boolean
}

/**
 * 前稿交给下一位：≤1200 字直接内联；更长时成员平台能收这个 .md 附件就打成 review-stage-N.md，
 * 不能收就内联截断到约 4500 字并注明已截断。
 */
export function reviewMaterial(text: string, stageNo: number, platform: PlatformId, id = `review-stage-${stageNo}`): ReviewMaterial {
  const length = charCount(text)
  if (length <= REVIEW_ATTACH_OVER) return { inline: text, attachments: [], truncated: false }
  const name = `review-stage-${stageNo}.md`
  const data = base64Utf8(text)
  const file: AttachmentMeta = { id, name, mimeType: 'text/markdown', size: Math.ceil((data.length * 3) / 4), dataBase64: data }
  if (sendableAttachments(platform, [file]).length) {
    return { inline: `（前稿共 ${length} 字，全文见附件 ${attachmentLabel(file)}）\n\n开头：\n${clip(text, 300)}`, attachments: [file], truncated: false }
  }
  if (length <= REVIEW_INLINE_MAX) return { inline: text, attachments: [], truncated: false }
  return { inline: `${clip(text, REVIEW_INLINE_MAX)}\n\n（前稿共 ${length} 字，已截断，只给出前 ${REVIEW_INLINE_MAX} 字）`, attachments: [], truncated: true }
}

/** 评审：前稿怎么交给这位成员（附件 / 截断）；直接内联全文时没有说明。 */
export function reviewNote(previous: string, material: ReviewMaterial, memberName: string): string | undefined {
  const length = charCount(previous).toLocaleString('en-US')
  const file = material.attachments[0]
  if (file) return `前稿 ${length} 字，已作为附件 ${file.name} 发给 @${memberName}`
  if (material.truncated) return `前稿 ${length} 字，已截断，只给 @${memberName} 前 ${REVIEW_INLINE_MAX.toLocaleString('en-US')} 字`
  return undefined
}

/** 接力：点名那条回复超过 600 字时，只收到了前 600 字。 */
export function relayNote(fromName: string, fromText: string): string | undefined {
  return charCount(fromText) > RELAY_EXCERPT ? `收到 @${fromName} 回复的前 ${RELAY_EXCERPT} 字` : undefined
}

// ── 阶段提示词（纯函数） ───────────────────────────────

export interface PromptBase {
  roomTitle: string
  member: Pick<RoomMember, 'name'>
  roster: Array<Pick<RoomMember, 'name'>>
  /** 用户的需求原文（含附件名、引用）。 */
  brief: string
}

const head = (p: PromptBase, role: string) =>
  `这是多人协作群「${p.roomTitle}」，你是 @${p.member.name}，${role}。群成员：${p.roster.map((m) => '@' + m.name).join('、')}。`

/** 用户需求文本：正文 + 附件名 + 引用。 */
export function briefText(message: Pick<RoomMessage, 'text' | 'attachments' | 'references'>): string {
  return [
    message.text,
    ...(message.attachments ?? []).map(attachmentLabel),
    ...(message.references ?? []).map((r) => `[引用：${r.label}]\n${r.text}`)
  ].join('\n\n')
}

export function parallelPrompt(p: PromptBase): string {
  return [
    head(p, '本轮所有成员同时、各自独立回答同一个需求'),
    '直接给出你自己的完整回答，先给结论。不要等别人、不要 @ 别人派活，也不要写 [FINAL]。',
    `用户的需求：\n${p.brief}`
  ].join('\n\n')
}

export interface ReviewPromptInput extends PromptBase {
  stage: WorkflowStage
  total: number
  /** 前面各阶段的稿和意见（已按 reviewMaterial 处理过的内联部分）。 */
  previous?: string
}

export function reviewPrompt(p: ReviewPromptInput): string {
  const flow = `评审流程共 ${p.total} 步：第 1 位出初稿，中间成员挑漏洞、给修改建议，最后一位综合定稿。你是第 ${p.stage.index} 步。`
  switch (p.stage.kind) {
    case 'draft':
      return [head(p, '负责出初稿'), flow,
        '请就用户需求写出完整的初稿，结构清楚、先给结论。不要写 [FINAL]，也不要 @ 别人。',
        `用户的需求：\n${p.brief}`].join('\n\n')
    case 'review':
      return [head(p, '负责审阅'), flow,
        '请逐条指出前稿的漏洞、错误和遗漏，每条给出具体的修改建议；不要重写全文，不要写 [FINAL]，也不要 @ 别人。',
        VERDICT_RULE,
        `用户的需求：\n${p.brief}`, `前稿与已有意见：\n${p.previous ?? ''}`].join('\n\n')
    default:
      return p.total <= 1
        ? [head(p, '负责直接给出定稿'), '请就用户需求给出完整的最终答案，第一行单独写 [FINAL]。', `用户的需求：\n${p.brief}`].join('\n\n')
        : [head(p, '负责综合定稿'), flow,
          '请综合初稿和各条审阅意见，给出最终完整版本（采纳合理意见，不采纳的简述理由）。第一行单独写 [FINAL]。',
          `用户的需求：\n${p.brief}`, `初稿与审阅意见：\n${p.previous ?? ''}`].join('\n\n')
  }
}

// ── GOXF #76 评审返工与复验（思路参考 w01fb0ss/pibot 的复核步骤，Apache-2.0；代码自写）──

/** 每个审阅阶段最多返工几次；到上限仍不通过就带着意见进入下一段。 */
export const REVIEW_REPAIR_MAX = 2

const VERDICT_RULE = '最后一行单独写「结论：通过」或「结论：不通过」。不通过时，上面要列出必须改的点；只是建议、不改也行的，写通过。'

export type ReviewVerdict = 'pass' | 'fail'

/** 审阅 / 复验回复里的结论行（只看最后 3 行非空行）；找不到返回 undefined。 */
export function reviewVerdict(text: string): ReviewVerdict | undefined {
  const lines = text.split(/\r?\n/u).map((l) => l.trim()).filter(Boolean).slice(-3).reverse()
  for (const line of lines) {
    const m = /^[*_#>\s【\[]*(?:结论|审阅结论|复验结论|verdict)[*_\s】\]]*[:：]\s*[*_]*\s*(不通过|未通过|通过|fail|pass)/iu.exec(line)
    if (m) return /^(?:不通过|未通过|fail)$/iu.test(m[1]!) ? 'fail' : 'pass'
  }
  return undefined
}

/** GOXF #76 气泡上的结论胶囊：只给审阅 / 复验回复；none = 没写结论（按通过处理）。 */
export function stageVerdict(stage: WorkflowStage | undefined, text: string): ReviewVerdict | 'none' | undefined {
  if (stage?.kind !== 'review' && stage?.kind !== 'recheck') return undefined
  return reviewVerdict(text) ?? 'none'
}

export interface RepairPromptInput extends PromptBase {
  reviewer: string
  attempt: number
  /** 当前这一版稿（内联部分）。 */
  draft: string
  /** 审阅者的意见。 */
  comments: string
}

export function repairPrompt(p: RepairPromptInput): string {
  return [head(p, '负责按审阅意见返工'),
    `审阅者 @${p.reviewer} 认为这一版不通过（第 ${p.attempt} 次返工，最多 ${REVIEW_REPAIR_MAX} 次）。请逐条按意见修改，给出完整的新版本；意见不合理的可以不改，但要说明理由。不要写 [FINAL]，也不要 @ 别人。`,
    `用户的需求：\n${p.brief}`, `当前这一版：\n${p.draft}`, `@${p.reviewer} 的意见：\n${p.comments}`].join('\n\n')
}

export interface RecheckPromptInput extends PromptBase {
  author: string
  attempt: number
  /** 你上一次的意见。 */
  comments: string
  /** 作者改后的新版本（内联部分）。 */
  revised: string
}

export function recheckPrompt(p: RecheckPromptInput): string {
  return [head(p, '负责复验'),
    `你上次的审阅意见已交给 @${p.author} 修改（第 ${p.attempt} 次）。请只核对你提的问题是否都改好了，不要提新的小问题；没改好的逐条指出。不要写 [FINAL]，也不要 @ 别人。`,
    VERDICT_RULE,
    `用户的需求：\n${p.brief}`, `你上次的意见：\n${p.comments}`, `修改后的版本：\n${p.revised}`].join('\n\n')
}

export interface RelayPromptInput extends PromptBase {
  hop: number
  maxHops: number
  /** 谁点了你、他回复的前 600 字；起点（hop 0）没有。 */
  from?: { name: string; excerpt: string; total?: number }
  /** 已经发过言的人（不要再点）。 */
  visitedNames: string[]
}

export function relayPrompt(p: RelayPromptInput): string {
  const canPass = p.hop < p.maxHops
  return [
    head(p, p.hop ? `接到第 ${p.hop} 棒接力` : '接力的第一棒'),
    p.from && (p.from.total && p.from.total > RELAY_EXCERPT
      ? `@${p.from.name} 把任务接力给你，他的回复（已截断：原文 ${p.from.total} 字，这里只有前 ${RELAY_EXCERPT} 字；缺的部分需要时请他补充）：\n${p.from.excerpt}`
      : `@${p.from.name} 把任务接力给你，他的回复：\n${p.from.excerpt}`),
    canPass
      ? `完成你这部分后，如需别人接着做，在回复里写「@成员名 + 要他做的事」，最多点 ${RELAY_PER_HOP} 人；` +
        `已发过言的人不要再点${p.visitedNames.length ? `（${p.visitedNames.map((n) => '@' + n).join('、')}）` : ''}。不需要再接力时第一行写 [FINAL]。`
      : '这是最后一棒，不要再 @ 别人，直接给出完整结果，第一行写 [FINAL]。',
    `用户的需求：\n${p.brief}`
  ].filter(Boolean).join('\n\n')
}
