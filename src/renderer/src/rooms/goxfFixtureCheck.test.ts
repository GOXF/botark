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

describe('fixture check: 发给平台的原文', () => {
  const sent = [{ accountId: 'fb', text: '开头 ……省略…… 结尾 [[NO_REPLY]]' }, { accountId: 'fb', text: '第二条' }]
  it('sentExcludes 看第一条，sentLastIncludes / sentLastExcludes 看最后一条', () => {
    expect(checkRoom({ sentExcludes: { fb: ['中段'] } }, { messages: [] }, sent)).toEqual([])
    expect(checkRoom({ sentExcludes: { fb: ['开头'] } }, { messages: [] }, sent)).toHaveLength(1)
    expect(checkRoom({ sentLastIncludes: { fb: ['第二条'] }, sentLastExcludes: { fb: ['[[NO_REPLY]]'] } }, { messages: [] }, sent)).toEqual([])
    expect(checkRoom({ sentLastExcludes: { fb: ['第二条'] } }, { messages: [] }, sent)).toHaveLength(1)
  })
})

describe('fixture check: 客套行（#98）', () => {
  it('courtesy 按顺序列出折成客套行的成员', () => {
    const room = { messages: [{ author: '甲', authorBotId: 'a', text: '初稿' }, { author: '乙', authorBotId: 'b', text: '收到', courtesy: true }] }
    expect(checkRoom({ courtesy: ['乙'] }, room, [])).toEqual([])
    expect(checkRoom({ courtesy: [] }, room, [])).toHaveLength(1)
  })
})

describe('fixture check: 群文件（#83）', () => {
  it('sentFiles 看最后一条的附件名，fileNotes 按顺序列出群文件系统行', () => {
    const sent = [{ accountId: 'fb', text: 'x', files: ['landing.html'] }]
    const room = { messages: [{ author: 'BotArk', notice: true, fileNote: 'sent', text: 'landing.html（来自 @甲）已作附件发给 @乙' }] }
    expect(checkRoom({ sentFiles: { fb: ['landing.html'], fa: [] }, fileNotes: ['landing.html（来自 @甲）已作附件发给 @乙'] }, room, sent)).toEqual([])
    expect(checkRoom({ sentFiles: { fb: [] } }, room, sent)).toHaveLength(1)
    expect(checkRoom({ fileNotes: [] }, room, sent)).toHaveLength(1)
  })
})
