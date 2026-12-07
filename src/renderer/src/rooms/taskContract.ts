import type { CollabRoom, RoomMember, RoomMessage } from './model'

/**
 * GOXF #101 派活时写「任务契约」（方案 docs/plans/rooms/feat-rooms-handoff-contract.md，
 * 借 Tigerose / Orca 的思路，没有搬代码）。派活消息里可选一个块：
 *   [TASK]
 *   目标：…
 *   交付：…
 *   验收：…；…
 *   [/TASK]
 * 接活的人提示词最前面单独列出这一棒的任务；交回派活的人时再附一次验收。只是提示，不自动判通过。
 * 群里照原文显示（用户 2026-12-07 选 A）。
 */
export interface TaskContract {
  goal?: string
  deliver?: string
  doneWhen?: string[]
}

export const TASK_RULE = '派活时可以用 [TASK] 块写清楚：第一行 [TASK]，然后「目标：」「交付：」「验收：」各一行（验收可写几条，用「；」隔开），最后一行 [/TASK]。'

const FIELD_LIMIT = 300
const LABELS: Array<[keyof TaskContract, RegExp]> = [
  ['goal', /^(?:目标|goal)\s*[:：]\s*/iu],
  ['deliver', /^(?:交付|deliver(?:able)?s?)\s*[:：]\s*/iu],
  ['doneWhen', /^(?:验收|done\s*when|acceptance)\s*[:：]\s*/iu]
]

/** 去掉代码块，代码块里的 [TASK] 不算。 */
const withoutCode = (text: string) => text.replace(/```[\s\S]*?(?:```|$)/g, '')

export function parseTaskContract(text: string): TaskContract | undefined {
  const block = /(?:^|\n)[\p{Zs}\t]*\[TASK\][\p{Zs}\t]*\r?\n([\s\S]*?)\r?\n[\p{Zs}\t]*\[\/TASK\][\p{Zs}\t]*(?:\r?\n|$)/iu.exec(withoutCode(text))
  if (!block) return
  const contract: TaskContract = {}
  let last: keyof TaskContract | undefined
  for (const raw of block[1]!.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*•]\s*/u, '')
    if (!line) continue
    const hit = LABELS.find(([, re]) => re.test(line))
    if (hit) {
      last = hit[0]
      const value = line.replace(hit[1], '').trim()
      if (last === 'doneWhen') contract.doneWhen = [...(contract.doneWhen ?? []), ...splitItems(value)]
      else if (value) contract[last] = clip(value)
    } else if (last === 'doneWhen') {
      contract.doneWhen = [...(contract.doneWhen ?? []), ...splitItems(line)]
    } else if (last) {
      contract[last] = clip(`${contract[last] ?? ''} ${line}`.trim())
    }
  }
  if (contract.doneWhen && !contract.doneWhen.length) delete contract.doneWhen
  return contract.goal || contract.deliver || contract.doneWhen ? contract : undefined
}

const clip = (s: string) => [...s].slice(0, FIELD_LIMIT).join('')
const splitItems = (s: string) => s.split(/[;；]/u).map((x) => clip(x.trim().replace(/^\d+[.、)]\s*/u, ''))).filter(Boolean)

function lines(task: TaskContract): string[] {
  return [
    task.goal && `目标：${task.goal}`,
    task.deliver && `交付：${task.deliver}`,
    task.doneWhen && `验收：\n${task.doneWhen.map((d, i) => `${i + 1}. ${d}`).join('\n')}`
  ].filter((x): x is string => Boolean(x))
}

/** 接活的人：派给他的那条消息带任务块时，这一棒的任务。 */
export function receiverTaskSection(trigger: RoomMessage | undefined, member: RoomMember): string | undefined {
  if (!trigger?.authorBotId || trigger.authorBotId === member.botId) return
  const task = parseTaskContract(trigger.text)
  if (!task) return
  return [
    `你这一棒的任务（@${trigger.author} 派的）：`,
    ...lines(task),
    task.doneWhen ? '回复末尾按验收逐条写 ✓ 或 ✗。' : ''
  ].filter(Boolean).join('\n')
}

const mentions = (text: string, name: string) => text.toLowerCase().includes(`@${name.toLowerCase()}`)

/** 交回派活的人：他之前派给这位成员、带验收的那条任务。 */
export function assignerCheckSection(room: CollabRoom, member: RoomMember, trigger: RoomMessage | undefined): string | undefined {
  if (!trigger?.authorBotId || trigger.authorBotId === member.botId) return
  const end = room.messages.findIndex((m) => m.id === trigger.id)
  const before = end >= 0 ? room.messages.slice(0, end) : room.messages
  const assignment = before.findLast((m) => m.authorBotId === member.botId &&
    (m.handoffBotIds?.includes(trigger.authorBotId!) || mentions(m.text, trigger.author)))
  const task = assignment && parseTaskContract(assignment.text)
  if (!task?.doneWhen) return
  return `你派给 @${trigger.author} 的验收（对照着收，没达到就说哪条没达到）：\n${task.doneWhen.map((d, i) => `${i + 1}. ${d}`).join('\n')}`
}
