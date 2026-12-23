/**
 * GOXF 群记忆界面（#71，效果图 v39-room-memory）用到的纯函数：
 * - 状态卡文字 ↔「目标 / 已定 / 待办」三段（仍存成 room.memory.state.text 一段文字，成员 room_memory.state 读到的就是它）；
 * - 「记为决定」的消息摘要、决定行的时间格式、右栏「已更新 HH:mm」。
 * 不依赖 zustand / React。
 */
import { isHumanRoomMessage, stripFinalPrefix, type RoomMessage } from './model'
import { MEMORY_DECISION_LIMIT, type RoomDecision, type RoomMemory } from './roomMemory'

export const STATE_FIELDS = [
  { key: 'goal', label: '目标', aliases: ['目标'] },
  { key: 'decided', label: '已定', aliases: ['已定', '当前结论', '结论'] },
  { key: 'todo', label: '待办', aliases: ['待办'] }
] as const

export type StateFieldKey = (typeof STATE_FIELDS)[number]['key']
export type StateSections = Record<StateFieldKey, string> & { /** 不在三段标题下的文字（手写或旧格式），原样保留。 */ other: string }

const HEADING = new RegExp(
  `^\\s*(?:[#>*\\-]+\\s*)?(${STATE_FIELDS.flatMap((f) => f.aliases).join('|')})\\s*[：:]\\s*(.*)$`
)

/** 把状态卡文字拆成三段；认「目标：」「已定：」「待办：」开头的行（「当前结论：」算已定），其余放 other。 */
export function parseStateSections(text: string | undefined): StateSections {
  const out: StateSections = { goal: '', decided: '', todo: '', other: '' }
  const buckets: Record<keyof StateSections, string[]> = { goal: [], decided: [], todo: [], other: [] }
  let current: keyof StateSections = 'other'
  for (const line of (text ?? '').split('\n')) {
    const m = HEADING.exec(line)
    if (m) {
      current = STATE_FIELDS.find((f) => (f.aliases as readonly string[]).includes(m[1]!))!.key
      if (m[2]!.trim()) buckets[current].push(m[2]!.trim())
      continue
    }
    buckets[current].push(line)
  }
  for (const key of Object.keys(buckets) as Array<keyof StateSections>) out[key] = buckets[key].join('\n').trim()
  return out
}

/** 三段写回一段文字（空段不写）；other 放最前，这样再拆时不会并进最后一段。 */
export function formatStateSections(sections: Partial<StateSections>): string {
  const parts: string[] = []
  const other = (sections.other ?? '').trim()
  if (other) parts.push(other)
  for (const f of STATE_FIELDS) {
    const body = (sections[f.key] ?? '').trim()
    if (body) parts.push(`${f.label}：${body}`)
  }
  return parts.join('\n')
}

/** 「记为决定」用的摘要：去掉 [FINAL]、Markdown 记号，压成一行，最多 120 字。 */
export const DECISION_SUMMARY_LIMIT = Math.min(120, MEMORY_DECISION_LIMIT)
export function decisionSummary(text: string): string {
  const plain = stripFinalPrefix(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const all = [...plain]
  return all.length > DECISION_SUMMARY_LIMIT ? all.slice(0, DECISION_SUMMARY_LIMIT - 1).join('') + '…' : plain
}

/** 决定的「谁」：成员消息记成员名，用户自己的消息记「我」。 */
export function decisionAuthor(message: Pick<RoomMessage, 'author' | 'authorBotId' | 'handoff'>): string {
  return isHumanRoomMessage(message as RoomMessage) ? '我' : message.author
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 「12-05 14:40」（本机时区）。 */
export function decisionTime(at: number): string {
  const d = new Date(at)
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 右栏一行：「12-05 14:40 改用灰度发布（@码农）」。 */
export function decisionLine(d: Pick<RoomDecision, 'text' | 'at' | 'by'>): string {
  const who = d.by ? (d.by === '我' ? '（我）' : `（@${d.by}）`) : ''
  return `${d.at ? decisionTime(d.at) + ' ' : ''}${d.text}${who}`
}

/** 最近决定，新的在前。 */
export function recentDecisions(memory: Pick<RoomMemory, 'recordedDecisions'> | undefined, limit = 5): RoomDecision[] {
  return [...(memory?.recordedDecisions ?? [])].reverse().slice(0, limit)
}

/** 群记忆最后一次改动的时间（状态卡或决定），没有则 0。 */
export function memoryUpdatedAt(memory: Pick<RoomMemory, 'state' | 'recordedDecisions'> | undefined): number {
  return Math.max(memory?.state?.updatedAt ?? 0, ...(memory?.recordedDecisions ?? []).map((d) => d.at))
}

/** 「已更新 14:52」；不是今天时带日期「已更新 12-04 14:52」。 */
export function updatedTag(at: number, now = Date.now()): string | undefined {
  if (!at) return undefined
  const a = new Date(at)
  const b = new Date(now)
  const sameDay = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  return `已更新 ${sameDay ? `${pad(a.getHours())}:${pad(a.getMinutes())}` : decisionTime(at)}`
}

/** 群里那条 room_memory 结果消息（只给发起成员看）：灰字说明取自 references。 */
export function isMemoryQueryMessage(message: Pick<RoomMessage, 'author' | 'authorBotId' | 'privateTo'>): boolean {
  return Boolean(message.privateTo) && !message.authorBotId && message.author === 'Tool'
}

export function memoryQueryLabel(message: Pick<RoomMessage, 'references'>): string {
  return message.references?.find((r) => r.label === 'Requested tool')?.text || '查了群记忆'
}
