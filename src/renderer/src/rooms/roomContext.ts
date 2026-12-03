/**
 * GOXF 群共享背景：成员视角（角色）、群共享技能、群背景文字。
 *
 * 纯函数模块（不依赖 zustand / IPC）：
 * - 指纹：群背景 + 启用的技能 + 该成员角色 + 成员会话，算一个短哈希；
 *   只有指纹变了、或成员会话新建/重置（cursor = 0）时，才把整段背景注入提示词。
 * - 「沉淀本轮结论」：把指定消息摘要追加进群背景，超上限从最旧部分截掉。
 * - 「新话题」：所有成员换新会话、清掉指纹，并记下话题起点，之后的提示词不再带旧话题的消息。
 *
 * 思路参考叠号 session_manager.rs（compute_group_knowledge_fingerprint /
 * sanitize_shared_context_for_hark / append_group_shared_context），代码为自写。
 */
import type { CollabRoom, RoomMember, RoomMessage } from './model'

export interface SharedSkill {
  id: string
  name: string
  content: string
  enabled: boolean
}

/** 群背景上限（字）。 */
export const SHARED_CONTEXT_LIMIT = 8000
/** 注入提示词的技能总长上限（字）。 */
export const SKILL_PROMPT_LIMIT = 4000
export const MAX_SHARED_SKILLS = 30
export const SKILL_NAME_LIMIT = 40
export const ROLE_LIMIT = 200
/** 每条被沉淀的消息最多保留多少字。 */
export const DISTILL_ITEM_LIMIT = 800
/** 「新话题」分界消息的文字；也用来识别分界。 */
export const NEW_TOPIC_TEXT = '—— 新话题 ——'

type ContextRoom = Pick<CollabRoom, 'sharedContext' | 'sharedSkills' | 'memberRoles'>

// ---------- 规范化（存储读回、store 动作写入都走这里） ----------

/** 群背景：去首尾空白，超上限保留最新部分。 */
export function normalizeSharedContext(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = keepNewest(raw.trim(), SHARED_CONTEXT_LIMIT)
  return text || undefined
}

export function normalizeSharedSkills(raw: unknown): SharedSkill[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const seen = new Set<string>()
  const skills: SharedSkill[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const s = item as Record<string, unknown>
    const id = typeof s.id === 'string' ? s.id.trim() : ''
    const name = typeof s.name === 'string' ? s.name.trim().slice(0, SKILL_NAME_LIMIT) : ''
    const content = typeof s.content === 'string' ? s.content.trim().slice(0, SKILL_PROMPT_LIMIT) : ''
    if (!id || seen.has(id) || (!name && !content)) continue
    seen.add(id)
    skills.push({ id, name: name || '未命名技能', content, enabled: s.enabled !== false })
    if (skills.length >= MAX_SHARED_SKILLS) break
  }
  return skills.length ? skills : undefined
}

/** 角色：botId → 视角文字；空的去掉；给了成员名单时只留群里的成员。 */
export function normalizeMemberRoles(raw: unknown, members?: ReadonlyArray<Pick<RoomMember, 'botId'>>): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const allowed = members ? new Set(members.map((m) => m.botId)) : undefined
  const roles: Record<string, string> = {}
  for (const [botId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'string' || (allowed && !allowed.has(botId))) continue
    const role = value.replace(/\s+/g, ' ').trim().slice(0, ROLE_LIMIT)
    if (role) roles[botId] = role
  }
  return Object.keys(roles).length ? roles : undefined
}

// ---------- 指纹 ----------

/** cyrb53：53 位字符串哈希，够区分「内容有没有变」，不做安全用途。 */
function hash53(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

export function enabledSkills(room: ContextRoom): SharedSkill[] {
  return (room.sharedSkills ?? []).filter((s) => s.enabled && (s.name.trim() || s.content.trim()))
}

function hasSharedContent(room: ContextRoom, botId: string): boolean {
  return Boolean(room.sharedContext?.trim() || enabledSkills(room).length || room.memberRoles?.[botId]?.trim())
}

/**
 * 该成员此刻应持有的背景指纹。会话（sessionId / hermesSessionKey）也算进去：
 * 会话换了，对方就没见过背景，指纹自然不同。没有任何背景时返回空串。
 */
export function roomContextFingerprint(room: ContextRoom, botId: string, session?: string): string {
  if (!hasSharedContent(room, botId)) return ''
  return hash53(JSON.stringify([
    room.sharedContext?.trim() ?? '',
    enabledSkills(room).map((s) => [s.id, s.name, s.content]),
    room.memberRoles?.[botId]?.trim() ?? '',
    session ?? ''
  ]))
}

/** 是否要把整段背景发给这位成员。 */
export function needsRoomContext(
  room: ContextRoom,
  member: Pick<RoomMember, 'botId' | 'cursor' | 'contextFingerprint'>,
  session?: string
): boolean {
  const fingerprint = roomContextFingerprint(room, member.botId, session)
  if (!fingerprint) return false
  return member.cursor === 0 || member.contextFingerprint !== fingerprint
}

// ---------- 提示词片段 ----------

/** 技能逐条拼接，总长约 SKILL_PROMPT_LIMIT 封顶；第一条放不下时截断，其余放不下的整条省略。 */
export function skillLines(skills: ReadonlyArray<SharedSkill>, limit = SKILL_PROMPT_LIMIT): { lines: string[]; omitted: number } {
  const lines: string[] = []
  let total = 0
  let omitted = 0
  for (const skill of skills) {
    const line = `【${skill.name}】${skill.content.trim()}`
    if (total + line.length > limit) {
      if (!lines.length) {
        lines.push(line.slice(0, Math.max(0, limit - 1)) + '…')
        total = limit
      } else omitted++
      continue
    }
    lines.push(line)
    total += line.length + 1
  }
  return { lines, omitted }
}

/** Hark 等拒绝多 Bot 协作框架的成员：去掉「本轮结论 / @成员名」这类群聊痕迹。 */
export function neutralizeSharedContext(raw: string): string {
  return raw.split('\n').map((line) => {
    const t = line.trim()
    const header = /^\[本轮结论(?:[\s·]+(.*?))?\]$/u.exec(t)
    if (header) return header[1]?.trim() ? `背景要点（${header[1].trim()}）：` : '背景要点：'
    const point = /^- @[^:：\n]{1,60}[:：]\s*(.*)$/u.exec(t)
    if (point) return `- ${point[1]}`
    return line
  }).join('\n')
}

/** 整段背景（角色 + 群背景 + 技能）。neutral = Hark 那类成员用中性措辞。 */
export function roomContextBlock(room: ContextRoom, botId: string, neutral: boolean): string {
  const role = room.memberRoles?.[botId]?.trim()
  const context = room.sharedContext?.trim()
  const { lines, omitted } = skillLines(enabledSkills(room))
  const more = omitted ? `（另有 ${omitted} 条因长度省略）` : ''
  if (neutral) {
    return [
      role && `请从「${role}」的角度回答。`,
      context && `背景资料（供参考）：\n${neutralizeSharedContext(context)}`,
      lines.length && `回答要求：\n${lines.join('\n')}${more}`
    ].filter(Boolean).join('\n\n')
  }
  return [
    '【群共享背景】以下内容群里所有成员共享，之后的轮次不再重复发送，请记住。',
    role && `你在本群的视角：${role}。请从这个角度发言。`,
    context && `群背景：\n${context}`,
    lines.length && `群共享技能（回答时遵守）：\n${lines.join('\n')}${more}`
  ].filter(Boolean).join('\n\n')
}

/**
 * 挂钩：要注入时把背景放在提示词前面；不需要时原样返回。
 * session = 发送这一轮时用的会话（新会话尚未分配时为空，此时 cursor 一定是 0）。
 */
export function withRoomContext(
  prompt: string,
  room: ContextRoom,
  member: Pick<RoomMember, 'botId' | 'cursor' | 'contextFingerprint'>,
  session: string | undefined,
  neutral: boolean
): string {
  if (!needsRoomContext(room, member, session)) return prompt
  const block = roomContextBlock(room, member.botId, neutral)
  return block ? `${block}\n\n${prompt}` : prompt
}

// ---------- 沉淀本轮结论 ----------

function keepNewest(text: string, limit: number): string {
  if (text.length <= limit) return text
  let cut = text.slice(text.length - limit)
  // 尽量从整行开始，免得开头是半句话。
  const newline = cut.indexOf('\n')
  if (newline >= 0 && newline < 200) cut = cut.slice(newline + 1)
  return cut.trimStart()
}

function summarize(text: string, limit = DISTILL_ITEM_LIMIT): string {
  const body = text.replace(/^\s*\[FINAL\]\s*/i, '').replace(/\s+/g, ' ').trim()
  return body.length > limit ? body.slice(0, limit - 1) + '…' : body
}

/** 默认沉淀哪些消息：有 [FINAL] 就取它，否则取最近一条人类消息之后的成员回复。 */
export function distillTargets(room: Pick<CollabRoom, 'messages' | 'finalId'>): RoomMessage[] {
  const final = room.finalId ? room.messages.find((m) => m.id === room.finalId) : undefined
  if (final) return [final]
  const lastFinal = room.messages.findLast((m) => m.final)
  const lastHuman = room.messages.findLastIndex((m) => !m.authorBotId && !m.notice)
  const round = room.messages.slice(lastHuman + 1).filter((m) => m.authorBotId && !m.notice && !m.localOnly && m.text.trim())
  return round.length ? round : lastFinal ? [lastFinal] : []
}

/**
 * 把消息摘要追加进群背景（纯函数），返回新的群背景。
 * label：分组标题里的议题/时间，例如「2026-12-03 10:40」。
 */
export function distillToContext(sharedContext: string | undefined, messages: ReadonlyArray<RoomMessage>, label = ''): string {
  const points = messages
    .map((m) => ({ who: m.author, text: summarize(m.text) }))
    .filter((p) => p.text)
    .map((p) => `- @${p.who}: ${p.text}`)
  const previous = sharedContext?.trim() ?? ''
  if (!points.length) return previous
  const snippet = [`[本轮结论${label.trim() ? ` · ${label.trim()}` : ''}]`, ...points].join('\n')
  return keepNewest(previous ? `${previous}\n\n${snippet}` : snippet, SHARED_CONTEXT_LIMIT)
}

// ---------- 新话题 ----------

/** 新话题起点：最后一条「新话题」分界消息之后的下标；没有分界时为 0。 */
export function topicStartIndex(room: Pick<CollabRoom, 'messages' | 'topicStartId'>): number {
  if (!room.topicStartId) return 0
  const index = room.messages.findIndex((m) => m.id === room.topicStartId)
  return index >= 0 ? index + 1 : 0
}

/**
 * 「新话题」（纯函数）：每位成员换新会话、cursor 归零、清掉背景指纹；
 * 追加一条分界消息并记为话题起点，下次每位成员重新收到背景，但不再收到旧话题的消息。
 */
export function startNewTopicRoom(
  room: CollabRoom,
  fresh: (platform: RoomMember['platform']) => Partial<RoomMember>,
  marker: RoomMessage
): CollabRoom {
  return {
    ...room,
    brief: '',
    finalId: undefined,
    topicStartId: marker.id,
    messages: [...room.messages, marker],
    members: room.members.map((m) => ({ ...m, ...fresh(m.platform), contextFingerprint: undefined }))
  }
}
