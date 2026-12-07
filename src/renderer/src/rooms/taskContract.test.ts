import { expect, it } from 'vitest'
import { turnPrompt, type CollabRoom, type RoomMember } from './model'
import { TASK_RULE, parseTaskContract } from './taskContract'

const BLOCK = '@B 请补充数据\n[TASK]\n目标：补充第二段的数据\n交付：一段 ≤150 字的文字\n验收：数字有出处；和第一段结论一致\n[/TASK]'

it('parses a task block with Chinese and English labels (#101)', () => {
  expect(parseTaskContract(BLOCK)).toEqual({
    goal: '补充第二段的数据', deliver: '一段 ≤150 字的文字', doneWhen: ['数字有出处', '和第一段结论一致']
  })
  expect(parseTaskContract('[TASK]\nGoal: tighten intro\nDone when: under 80 words; keeps the number\n[/TASK]')).toEqual({
    goal: 'tighten intro', doneWhen: ['under 80 words', 'keeps the number']
  })
  expect(parseTaskContract('[TASK]\n验收：\n1. 有出处\n2. 不超过三行\n[/TASK]')).toEqual({ doneWhen: ['有出处', '不超过三行'] })
})

it('ignores blocks that are unclosed, empty or in code (#101)', () => {
  expect(parseTaskContract('[TASK]\n目标：x')).toBeUndefined()
  expect(parseTaskContract('[TASK]\n\n[/TASK]')).toBeUndefined()
  expect(parseTaskContract('[TASK]\n随便写点\n[/TASK]')).toBeUndefined()
  expect(parseTaskContract('```\n[TASK]\n目标：x\n[/TASK]\n```')).toBeUndefined()
  expect(parseTaskContract('普通消息')).toBeUndefined()
})

const a: RoomMember = { name: 'A', botId: 'a', platform: 'dot', accountId: 'acc-a', cursor: 0 }
const b: RoomMember = { name: 'B', botId: 'b', platform: 'dot', accountId: 'acc-b', cursor: 0 }
const hark: RoomMember = { name: 'H', botId: 'h', platform: 'hark', accountId: 'acc-h', cursor: 0 }

it('gives the receiver its task first and the assigner its checks (#101)', () => {
  const room: CollabRoom = {
    id: 'r', title: 'T', members: [a, b], mode: 'auto', limit: 4, brief: 'Plan',
    messages: [
      { id: 'h1', author: 'User', text: 'Plan' },
      { id: 'p', author: 'A', authorBotId: 'a', text: BLOCK, handoffBotIds: ['b'] },
      { id: 'q', author: 'B', authorBotId: 'b', text: '数据：…… ✓ ✓' }
    ]
  }
  const forB = turnPrompt(room, b, room.messages[1])
  expect(forB.startsWith('你这一棒的任务（@A 派的）：\n目标：补充第二段的数据')).toBe(true)
  expect(forB).toContain('1. 数字有出处\n2. 和第一段结论一致')
  expect(forB).toContain('回复末尾按验收逐条写 ✓ 或 ✗。')
  const forA = turnPrompt(room, a, room.messages[2])
  expect(forA).toContain('你派给 @B 的验收')
  expect(forA).toContain('2. 和第一段结论一致')
  expect(forA).not.toContain('你这一棒的任务')
})

it('keeps the task section when the assigning post falls out of the window (#101)', () => {
  const filler = Array.from({ length: 80 }, (_, i) => ({ id: `f${i}`, author: 'A', authorBotId: 'a', text: 'x'.repeat(400) }))
  const room: CollabRoom = {
    id: 'r', title: 'T', members: [a, b], mode: 'auto', limit: 4, brief: 'Plan',
    messages: [{ id: 'h1', author: 'User', text: 'Plan' }, { id: 'p', author: 'A', authorBotId: 'a', text: BLOCK }, ...filler]
  }
  expect(turnPrompt(room, b, room.messages[1]).startsWith('你这一棒的任务')).toBe(true)
})

it('teaches the task block only to members who can delegate (#101)', () => {
  const auto: CollabRoom = { id: 'r', title: 'T', members: [a, b], mode: 'auto', limit: 4, brief: 'Plan', messages: [] }
  expect(turnPrompt(auto, a)).toContain(TASK_RULE)
  expect(turnPrompt({ ...auto, coordinatorId: 'a' }, b)).not.toContain(TASK_RULE)
  expect(turnPrompt({ ...auto, coordinatorId: 'a' }, a)).toContain(TASK_RULE)
  expect(turnPrompt({ ...auto, members: [hark] }, hark)).not.toContain(TASK_RULE)
})
