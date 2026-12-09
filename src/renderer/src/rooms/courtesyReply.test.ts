import { describe, expect, it } from 'vitest'
import { courtesyApplies, isCourtesyReply } from './courtesyReply'

describe('isCourtesyReply (#98)', () => {
  it.each(['收到', '收到，谢谢 @Grok 👍', '好的，谢谢！', '👍', '🙏🙏', 'OK!', 'Thanks @Dot', '我先查一下，稍后回复', '明白了解', '好的～', '没问题'])(
    'courtesy: %s', (text) => expect(isCourtesyReply(text)).toBe(true))
  it.each([
    '好的，结论是 A 方案', '收到，以下是三点意见：', '谢谢，补充一点：崩溃率要对比', '可以，用第二种写法', '[FINAL] 好的',
    '收到\n1. 数据已补', '不行', '不好', '没收到', '可以', '', '第 1 条建议补上对比'
  ])('not courtesy: %s', (text) => expect(isCourtesyReply(text)).toBe(false))
})

describe('courtesyApplies (#98)', () => {
  it('only for replies to another member, not to the 总控, not to a ping', () => {
    expect(courtesyApplies({ triggerFromBot: true, triggerText: '@乙 请补充数据', toCoordinator: false })).toBe(true)
    expect(courtesyApplies({ triggerFromBot: false, triggerText: '这样行吗', toCoordinator: false })).toBe(false)
    expect(courtesyApplies({ triggerFromBot: true, triggerText: '@乙 请补充数据', toCoordinator: true })).toBe(false)
    expect(courtesyApplies({ triggerFromBot: true, triggerText: '@乙 在吗，回一声', toCoordinator: false })).toBe(false)
  })
})
