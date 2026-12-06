/**
 * GOXF 群记忆（#71）：每个群自己的状态卡、决定记录，成员缺上文时按需查。
 *
 * 纯函数模块（不依赖 zustand / IPC）：
 * - 存放：`room.memory`（随 rooms.json 按群保存，群之间互不可见）。原文仍是 room.messages。
 * - 查询：`room_memory.*` 只读工具，走现有 `[TOOL]` 协议，但在本地执行：关键词匹配、不调用模型，
 *   查询本身不花 token；结果只回给发起查询的成员（privateTo），不进其他成员的增量，也不占轮数。
 * - 提示词：只在成员缺上文时（新会话 / 窗口外还有旧消息）放一行目录，不放正文。
 *
 * 思路参考 w01fb0ss/pibot（Apache-2.0）的线程历史按字数预算裁剪与「较早内容已省略」提示，
 * 以及服务器工作流 state.md / decisions.md 的分层；代码为自写。
 */
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import { isToolRequest } from './toolRequests'

export interface RoomMemoryState {
  text: string
  updatedAt: number
}

export interface RoomDecision {
  id: string
  text: string
  at: number
  /** 来源消息 id（可选）。 */
  sourceId?: string
  /** GOXF 界面：来源消息的作者名（「记为决定」时记下），右栏显示「（@谁）」。 */
  by?: string
}

export interface RoomMemory {
  state?: RoomMemoryState
  decisions?: RoomDecision[]
}

export const MEMORY_TOOL_PREFIX = 'room_memory.'
export const MEMORY_TOOLS = ['room_memory.state', 'room_memory.decisions', 'room_memory.search', 'room_memory.messages'] as const
/** 每位成员每轮最多查几次。 */
export const MEMORY_CALLS_PER_TURN = 2
/** 状态卡上限（字）。 */
export const MEMORY_STATE_LIMIT = 1500
export const MEMORY_DECISION_LIMIT = 300
export const MEMORY_MAX_DECISIONS = 200
/** 一次查询结果上限（字）；messages 单独上限。 */
export const MEMORY_RESULT_LIMIT = 1500
export const MEMORY_MESSAGES_LIMIT = 2000
export const MEMORY_SEARCH_HITS = 5
/** 提示词里最近原文的字数预算，以及最多条数。 */
export const PROMPT_HISTORY_BUDGET = 6000
export const PROMPT_HISTORY_MAX = 40

const chars = (text: string) => [...text].length
const clip = (text: string, limit: number) => {
  const all = [...text]
  return all.length > limit ? all.slice(0, Math.max(0, limit - 1)).join('') + '…' : text
}
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

// ---------- 规范化 ----------

export function normalizeRoomMemory(raw: unknown): RoomMemory | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const memory: RoomMemory = {}
  const s = r.state as Record<string, unknown> | undefined
  if (s && typeof s === 'object' && typeof s.text === 'string' && s.text.trim()) {
    memory.state = { text: clip(s.text.trim(), MEMORY_STATE_LIMIT), updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : 0 }
  }
  if (Array.isArray(r.decisions)) {
    const seen = new Set<string>()
    const decisions: RoomDecision[] = []
    for (const item of r.decisions) {
      if (!item || typeof item !== 'object') continue
      const d = item as Record<string, unknown>
      const id = typeof d.id === 'string' ? d.id : ''
      const text = typeof d.text === 'string' ? oneLine(d.text) : ''
      if (!id || !text || seen.has(id)) continue
      seen.add(id)
      decisions.push({
        id, text: clip(text, MEMORY_DECISION_LIMIT), at: typeof d.at === 'number' ? d.at : 0,
        ...(typeof d.sourceId === 'string' ? { sourceId: d.sourceId } : {}),
        ...(typeof d.by === 'string' && d.by.trim() ? { by: clip(oneLine(d.by), 40) } : {})
      })
    }
    if (decisions.length) memory.decisions = decisions.slice(-MEMORY_MAX_DECISIONS)
  }
  return memory.state || memory.decisions ? memory : undefined
}

export function withMemoryState(memory: RoomMemory | undefined, text: string, now = Date.now()): RoomMemory | undefined {
  const body = text.trim()
  const next: RoomMemory = { ...memory }
  if (body) next.state = { text: clip(body, MEMORY_STATE_LIMIT), updatedAt: now }
  else delete next.state
  return normalizeRoomMemory(next)
}

export function withDecision(memory: RoomMemory | undefined, decision: RoomDecision): RoomMemory | undefined {
  return normalizeRoomMemory({ ...memory, decisions: [...(memory?.decisions ?? []), decision] })
}

export function withoutDecision(memory: RoomMemory | undefined, id: string): RoomMemory | undefined {
  return normalizeRoomMemory({ ...memory, decisions: (memory?.decisions ?? []).filter((d) => d.id !== id) })
}

// ---------- 谁能看见哪条消息 ----------

/** 群记忆查询结果只给发起的成员看。 */
export function visibleTo(message: RoomMessage, botId: string): boolean {
  return !message.privateTo || message.privateTo === botId
}

/** 能被搜到 / 取到的原文：去掉提示、私有结果、工具请求。 */
function searchable(message: RoomMessage): boolean {
  if (message.notice || message.privateTo) return false
  if (message.authorBotId && isToolRequest(message.text)) return false
  return Boolean(message.text.trim())
}

// ---------- 提示词窗口 ----------

/**
 * 从 `from` 起，按字数预算往前取最近的消息，返回起点下标。
 * 至少保留最后一条（即使它本身超预算），最多 PROMPT_HISTORY_MAX 条。
 */
export function budgetStart(
  messages: ReadonlyArray<RoomMessage>, from: number, botId: string,
  budget = PROMPT_HISTORY_BUDGET, max = PROMPT_HISTORY_MAX
): number {
  let used = 0
  let count = 0
  let start = messages.length
  for (let i = messages.length - 1; i >= from; i--) {
    const m = messages[i]!
    if (!visibleTo(m, botId)) { start = i; continue }
    const size = chars(m.text) + chars(m.author) + 3
    if (count > 0 && (used + size > budget || count >= max)) break
    used += size
    count++
    start = i
  }
  return Math.max(from, Math.min(start, messages.length))
}

/** 窗口外被省略的可见消息条数。 */
export function omittedCount(messages: ReadonlyArray<RoomMessage>, from: number, start: number, botId: string): number {
  let n = 0
  for (let i = from; i < start; i++) {
    const m = messages[i]!
    if (m.privateTo && m.privateTo !== botId) continue
    if (searchable(m)) n++
  }
  return n
}

/**
 * 一行目录 + 工具说明：只在成员缺上文时给（新会话，或窗口外还有旧消息）。
 * 不放正文；成员自己决定要不要查。
 */
export function memoryIndexBlock(room: Pick<CollabRoom, 'messages' | 'memory'>, opts: { freshSession: boolean; omitted: number; total: number }): string {
  const state = room.memory?.state
  const decisions = room.memory?.decisions?.length ?? 0
  if (!opts.omitted && !(opts.freshSession && (state || decisions))) return ''
  const goal = state ? oneLine(state.text.split('\n').find((l) => l.trim()) ?? '').slice(0, 60) : ''
  const parts = [
    goal && `状态卡：${goal}`,
    decisions ? `决定 ${decisions} 条` : '',
    `历史 ${opts.total} 条`
  ].filter(Boolean).join('；')
  return [
    `本群有共享记忆（${parts}）。` +
      (opts.omitted ? `更早还有 ${opts.omitted} 条消息这次没带上。` : '') +
      '只在你缺上文、需要早先的结论时才查，不要每次都查，也不要猜。',
    '查询方法：单独回复一行 [TOOL] 加 JSON，例如 [TOOL] {"name":"room_memory.search","args":{"query":"关键词"}}。' +
      '可用：room_memory.state（状态卡）、room_memory.decisions {"limit":10}、room_memory.search {"query":"…"}（返回编号和摘要）、' +
      `room_memory.messages {"from":编号,"to":编号}（取原文）。查询不需要批准，结果只给你看，每轮最多 ${MEMORY_CALLS_PER_TURN} 次。`
  ].join('\n')
}

// ---------- 查询（本地执行，零 token） ----------

export function isRoomMemoryTool(name: string): boolean {
  return name.startsWith(MEMORY_TOOL_PREFIX)
}

/** 拆词：连续的拉丁/数字为一个词；中日韩文字取相邻两字。 */
export function searchTerms(query: string): string[] {
  const terms = new Set<string>()
  const lower = query.toLowerCase()
  for (const w of lower.match(/[\p{Script=Latin}\p{N}_]{2,}/gu) ?? []) terms.add(w)
  for (const run of lower.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu) ?? []) {
    if (run.length === 1) terms.add(run)
    for (let i = 0; i + 1 < run.length; i++) terms.add(run.slice(i, i + 2))
  }
  return [...terms]
}

function score(text: string, terms: string[]): number {
  const lower = text.toLowerCase()
  let s = 0
  for (const t of terms) {
    let at = lower.indexOf(t)
    let hits = 0
    while (at >= 0 && hits < 5) { hits++; at = lower.indexOf(t, at + t.length) }
    if (hits) s += 1 + Math.log2(hits) * 0.5
  }
  return s
}

const intArg = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? Math.trunc(n) : undefined
}

function fit(lines: string[], limit: number): string {
  const out: string[] = []
  let used = 0
  for (const line of lines) {
    const size = chars(line) + 1
    if (used + size > limit) { out.push(`（还有 ${lines.length - out.length} 条，超出 ${limit} 字没给）`); break }
    out.push(line)
    used += size
  }
  return out.join('\n')
}

/** 执行一次 room_memory 查询；只读当前群。参数不对时抛错，由调用方作为失败结果回给成员。 */
export function runRoomMemoryTool(room: Pick<CollabRoom, 'messages' | 'memory'>, name: string, args: Record<string, unknown>): string {
  return runRoomMemoryQuery(room, name, args).text
}

/** 同 runRoomMemoryTool，另给出查到几条（群里灰字「· N 条」用）。 */
export function runRoomMemoryQuery(
  room: Pick<CollabRoom, 'messages' | 'memory'>, name: string, args: Record<string, unknown>
): { text: string; count: number } {
  const msgs = room.messages
  switch (name) {
    case 'room_memory.state': {
      const state = room.memory?.state
      return state ? { text: `群状态卡：\n${state.text}`, count: 1 } : { text: '本群还没有状态卡。', count: 0 }
    }
    case 'room_memory.decisions': {
      const all = room.memory?.decisions ?? []
      if (!all.length) return { text: '本群还没有记录决定。', count: 0 }
      const limit = Math.min(Math.max(intArg(args.limit) ?? 10, 1), 50)
      const lines = all.slice(-limit).map((d) => `- ${d.text}`)
      const count = Math.min(limit, all.length)
      return { text: fit([`最近 ${count} 条决定（共 ${all.length} 条）：`, ...lines], MEMORY_RESULT_LIMIT), count }
    }
    case 'room_memory.search': {
      const query = typeof args.query === 'string' ? args.query.trim() : ''
      if (!query) throw new Error('room_memory.search 需要 query')
      const terms = searchTerms(query)
      if (!terms.length) throw new Error('room_memory.search 的 query 没有可搜的词')
      const hits: Array<{ s: number; line: string; order: number }> = []
      for (const d of room.memory?.decisions ?? []) {
        const s = score(d.text, terms)
        if (s > 0) hits.push({ s: s + 0.5, line: `决定：${clip(d.text, 120)}`, order: Number.MAX_SAFE_INTEGER })
      }
      msgs.forEach((m, i) => {
        if (!searchable(m)) return
        const s = score(m.text, terms)
        if (s > 0) hits.push({ s, line: `#${i + 1} [${m.author}] ${clip(oneLine(m.text), 80)}`, order: i })
      })
      if (!hits.length) return { text: `没有找到和「${clip(query, 40)}」相关的内容。`, count: 0 }
      const top = hits.sort((a, b) => b.s - a.s || b.order - a.order).slice(0, MEMORY_SEARCH_HITS)
      return { count: top.length, text: fit([`「${clip(query, 40)}」的前 ${top.length} 条结果（要原文用 room_memory.messages 按编号取）：`, ...top.map((h) => h.line)], MEMORY_RESULT_LIMIT) }
    }
    case 'room_memory.messages': {
      const from = intArg(args.from)
      const to = intArg(args.to) ?? from
      if (from === undefined || to === undefined) throw new Error('room_memory.messages 需要 from（编号）')
      const a = Math.max(1, Math.min(from, to))
      const b = Math.min(msgs.length, Math.max(from, to), a + 19)
      if (a > msgs.length) throw new Error(`编号超出范围，本群共 ${msgs.length} 条`)
      const lines: string[] = []
      for (let i = a; i <= b; i++) {
        const m = msgs[i - 1]!
        if (!searchable(m)) continue
        lines.push(`#${i} [${m.author}] ${m.text}`)
      }
      if (!lines.length) return { text: `#${a}–#${b} 没有可读的消息。`, count: 0 }
      return { text: fit(lines, MEMORY_MESSAGES_LIMIT), count: lines.length }
    }
    default:
      throw new Error(`没有这个群记忆工具：${name}（可用：${MEMORY_TOOLS.join('、')}）`)
  }
}

const MEMORY_TOOL_LABELS: Record<string, string> = {
  'room_memory.state': '状态卡', 'room_memory.decisions': '最近决定', 'room_memory.search': '搜索', 'room_memory.messages': '原文'
}

/**
 * 一次查询给群里看的灰字说明（效果图 v39-room-memory）：「@审稿 查了群记忆：「发布时间」· 2 条」。
 * count 缺省 = 查询失败或次数用完，不写条数。
 */
export function memoryCallLabel(member: Pick<RoomMember, 'name'>, name: string, args: Record<string, unknown>, count?: number): string {
  const from = intArg(args.from)
  const to = intArg(args.to) ?? from
  const what = typeof args.query === 'string' && args.query.trim() ? `「${clip(oneLine(args.query), 30)}」`
    : from !== undefined ? `原文 #${from}${to !== undefined && to !== from ? `–#${to}` : ''}`
    : MEMORY_TOOL_LABELS[name] ?? name.slice(MEMORY_TOOL_PREFIX.length)
  return `@${member.name} 查了群记忆：${what}${count === undefined ? '' : `${what.endsWith('」') ? '' : ' '}· ${count} 条`}`
}
