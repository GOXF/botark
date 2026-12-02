import { describe, expect, it } from 'vitest'
import { checkRoom } from '../../../../scripts/fixture/check.mjs'

const room = {
  finalId: 'p3',
  messages: [
    { id: 'p1', author: 'User', text: '开始' },
    { id: 'p2', author: '甲', authorBotId: 'a', text: '甲说' },
    { id: 'n1', author: 'BotArk', notice: true, text: '乙 本轮未送达。' },
    { id: 'p3', author: '乙', authorBotId: 'b', text: '[FINAL] 乙说' }
  ]
}

describe('fixture check', () => {
  it('passes a room that matches', () => {
    expect(checkRoom({ order: ['甲', '乙'], includes: ['甲说', '本轮未送达'], excludes: ['丙'], final: true, sentTo: { fa: 1 } }, room, [{ accountId: 'fa', text: 'x' }])).toEqual([])
  })
  it('names each thing that differs', () => {
    const problems = checkRoom({ order: ['乙', '甲'], includes: ['丙说'], excludes: ['甲说'], final: false, sentTo: { fb: 2 } }, room, [])
    expect(problems).toHaveLength(5)
    expect(problems[0]).toContain('甲 → 乙')
  })
})

describe('fixture check: routedTo', () => {
  it('compares the pick on the last human message', () => {
    const routed = { messages: [{ id: '1', author: 'User', text: 'q', routedTo: { name: '文案' } }] }
    expect(checkRoom({ routedTo: '文案' }, routed, [])).toEqual([])
    expect(checkRoom({ routedTo: null }, routed, [])).toHaveLength(1)
  })
})

describe('fixture check: 谁来答', () => {
  const room = {
    members: [{ name: '码农' }, { name: '总控' }],
    messages: [{ id: '1', author: 'User', text: 'q', routes: [{ name: '总控', reason: 'no-pick' }, { name: '备用', reason: 'quota' }] }]
  }
  it('routeReasons, routedTo from routes, members, sentIncludes', () => {
    expect(checkRoom({ routeReasons: ['no-pick', 'quota'], routedTo: '总控', members: ['码农', '总控'] }, room, [])).toEqual([])
    expect(checkRoom({ routeReasons: ['no-pick'] }, room, [])).toHaveLength(1)
    expect(checkRoom({ members: ['码农'] }, room, [])).toHaveLength(1)
    expect(checkRoom({ sentIncludes: { fz: ['点名'] } }, room, [{ accountId: 'fz', text: '要点名是谁做的' }])).toEqual([])
    expect(checkRoom({ sentIncludes: { fz: ['点名'] } }, room, [{ accountId: 'fz', text: '别的' }])).toHaveLength(1)
  })
})

describe('fixture check: 简短回复', () => {
  const room = { messages: [{ id: '1', author: 'User', text: 'q' }] }
  const sent = [
    { accountId: 'fa', text: '群公告：甲 · 旧' },
    { accountId: 'fb', text: '群公告：甲' },
    { accountId: 'fa', text: '群公告：甲 ……（全文 900 字，已省略）' }
  ]
  it('sentLastIncludes / sentLastExcludes look at the latest message only', () => {
    expect(checkRoom({ sentLastIncludes: { fa: ['全文 900 字'] }, sentLastExcludes: { fa: ['旧'] } }, room, sent)).toEqual([])
    expect(checkRoom({ sentLastIncludes: { fa: ['旧'] } }, room, sent)).toHaveLength(1)
    expect(checkRoom({ sentLastExcludes: { fa: ['全文'] } }, room, sent)).toHaveLength(1)
  })
  it('sentAllInclude needs every message, and at least one', () => {
    expect(checkRoom({ sentAllInclude: ['群公告：甲'] }, room, sent)).toEqual([])
    expect(checkRoom({ sentAllInclude: ['全文'] }, room, sent)).toEqual(['fa、fb 收到的消息缺「全文」'])
    expect(checkRoom({ sentAllInclude: ['x'] }, room, [])).toHaveLength(1)
  })
})
