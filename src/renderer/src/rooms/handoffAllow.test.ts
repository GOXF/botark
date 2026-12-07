import { expect, it } from 'vitest'
import { classifyRoomReply, turnPrompt, type CollabRoom, type RoomMember } from './model'
import { allowChoice, normalizeHandoffAllow, splitByAllow, withAllowChoice } from './handoffAllow'

const m = (botId: string, name: string): RoomMember => ({ botId, name, platform: 'dot', accountId: `acc-${botId}`, cursor: 0 })
const [a, b, c] = [m('a', 'A'), m('b', 'B'), m('c', 'C')]
const room = (handoffAllow?: CollabRoom['handoffAllow'], extra: Partial<CollabRoom> = {}): CollabRoom =>
  ({ id: 'r', title: 'T', members: [a, b, c], mode: 'auto', limit: 4, brief: 'Plan', messages: [], handoffAllow, ...extra })

it('filters handoffs by the speaker’s list (#102)', () => {
  expect(classifyRoomReply('@C please check this', 'a', [a, b, c], room({ a: ['b'] }))).toEqual({ kind: 'post', text: '@C please check this', botIds: [], blocked: ['c'] })
  expect(classifyRoomReply('@B please check this', 'a', [a, b, c], room({ a: ['b'] }))).toMatchObject({ botIds: ['b'] })
  expect(classifyRoomReply('[HANDOFF] ["b","c"]\nplease', 'a', [a, b, c], room({ a: ['b'] }))).toMatchObject({ botIds: ['b'], blocked: ['c'] })
  expect(classifyRoomReply('@C please check this', 'a', [a, b, c], room())).toMatchObject({ botIds: ['c'] })
  expect(classifyRoomReply('@B please check this', 'a', [a, b, c], room({ a: [] }))).toMatchObject({ botIds: [], blocked: ['b'] })
})

it('does not limit the 总控 (#102)', () => {
  expect(classifyRoomReply('@C please check this', 'a', [a, b, c], room({ a: [] }, { coordinatorId: 'a' }))).toMatchObject({ botIds: ['c'] })
  expect(classifyRoomReply('@C please check this', 'a', [a, b, c], room({ a: [] }), false, true)).toMatchObject({ botIds: ['c'] })
})

it('keeps a [FINAL] whose direct handoff is blocked as final (#102)', () => {
  expect(classifyRoomReply('[FINAL]\n@C 请看看', 'a', [a, b, c], room({ a: ['b'] })).kind).toBe('final')
})

it('stores, reads and cleans the list (#102)', () => {
  const r = room()
  expect(allowChoice(r, 'a')).toBe('all')
  const one = withAllowChoice(r, 'a', 'b')
  expect(one).toEqual({ a: ['b'] })
  expect(allowChoice({ handoffAllow: one }, 'a')).toBe('b')
  expect(allowChoice({ handoffAllow: withAllowChoice(r, 'a', 'none') }, 'a')).toBe('none')
  expect(withAllowChoice({ ...r, handoffAllow: { a: ['b'] } }, 'a', 'all')).toBeUndefined()
  // 名单里的人离群：退回所有人；离群的人自己的名单也去掉。
  expect(normalizeHandoffAllow({ a: ['c'], c: ['a'], b: [] }, [a, b])).toEqual({ b: [] })
  expect(normalizeHandoffAllow({ a: ['a', 'b', 7] })).toEqual({ a: ['b'] })
  expect(normalizeHandoffAllow('x')).toBeUndefined()
  expect(splitByAllow({}, 'a', ['b'])).toEqual({ allowed: ['b'], blocked: [] })
})

it('lists only allowed bot ids in the prompt (#102)', () => {
  const prompt = turnPrompt(room({ a: ['b'] }), a)
  expect(prompt).toContain('你只能把活交给：@B')
  expect(prompt).toContain('@B = "b"')
  expect(prompt).not.toContain('@C = "c"')
  expect(turnPrompt(room({ a: [] }), a)).toContain('这个群里你不派活')
  expect(turnPrompt(room(), a)).not.toContain('你只能把活交给')
})
