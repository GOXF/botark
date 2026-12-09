import { describe, expect, it } from 'vitest'
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import { turnPrompt } from './model'
import {
  MEMORY_RESULT_LIMIT, budgetStart, memoryIndexBlock, normalizeRoomMemory, omittedCount, runRoomMemoryTool,
  searchTerms, visibleTo, withDecision, withMemoryState, withoutDecision
} from './roomMemory'

const msg = (i: number, text: string, extra: Partial<RoomMessage> = {}): RoomMessage => ({ id: `m${i}`, author: extra.authorBotId ? 'A' : '用户', text, ...extra })
const member = (botId: string, cursor = 0): RoomMember => ({ botId, accountId: botId, platform: 'openai' as RoomMember['platform'], name: botId.toUpperCase(), cursor })
const room = (messages: RoomMessage[], extra: Partial<CollabRoom> = {}): CollabRoom => ({
  id: 'r1', title: '测试群', members: [member('a'), member('b')], messages, mode: 'auto', limit: 8, brief: '需求', ...extra
})

describe('roomMemory 规范化', () => {
  it('旧数据没有 memory 字段 → undefined', () => {
    expect(normalizeRoomMemory(undefined)).toBeUndefined()
    expect(normalizeRoomMemory({})).toBeUndefined()
  })
  it('状态卡截到 1500 字，决定去重、去空', () => {
    const m = normalizeRoomMemory({
      state: { text: 'x'.repeat(2000), updatedAt: 1 },
      decisions: [{ id: 'd1', text: '用 SQLite', at: 1 }, { id: 'd1', text: '重复', at: 2 }, { id: 'd2', text: '  ', at: 3 }]
    })!
    expect([...m.state!.text].length).toBe(1500)
    expect(m.decisions!.map((d) => d.id)).toEqual(['d1'])
  })
  it('写状态卡、追加和删除决定', () => {
    let m = withMemoryState(undefined, '目标：做登录页', 5)
    m = withDecision(m, { id: 'd1', text: '用 React', at: 6 })
    expect(m?.state?.updatedAt).toBe(5)
    expect(m?.decisions?.length).toBe(1)
    m = withoutDecision(m, 'd1')
    expect(m?.decisions).toBeUndefined()
    expect(withMemoryState(m, '')).toBeUndefined()
  })
})

describe('roomMemory 查询（本地、零 token）', () => {
  const messages = [
    msg(1, '我们要做一个记账应用'),
    msg(2, '数据库建议用 SQLite，轻量', { authorBotId: 'a' }),
    msg(3, '[TOOL] {"name":"room_memory.search","args":{"query":"数据库"}}', { authorBotId: 'b', localOnly: true }),
    msg(4, '私有结果：数据库', { author: 'Tool', privateTo: 'b', localOnly: true }),
    msg(5, '界面用 React', { authorBotId: 'b' })
  ]
  const r = room(messages, { memory: { state: { text: '目标：记账应用\n结论：SQLite', updatedAt: 1 }, decisions: [{ id: 'd1', text: '数据库定为 SQLite', at: 1 }] } })

  it('中文按相邻两字拆词', () => {
    expect(searchTerms('数据库 SQLite')).toEqual(expect.arrayContaining(['sqlite', '数据', '据库']))
  })
  it('search 返回编号和摘要，不含工具请求和别人的私有结果', () => {
    const out = runRoomMemoryTool(r, 'room_memory.search', { query: '数据库' })
    expect(out).toContain('#2 [A]')
    expect(out).toContain('决定：数据库定为 SQLite')
    expect(out).not.toContain('#3')
    expect(out).not.toContain('#4')
    expect([...out].length).toBeLessThanOrEqual(MEMORY_RESULT_LIMIT)
  })
  it('state / decisions / messages', () => {
    expect(runRoomMemoryTool(r, 'room_memory.state', {})).toContain('结论：SQLite')
    expect(runRoomMemoryTool(r, 'room_memory.decisions', { limit: 5 })).toContain('数据库定为 SQLite')
    const range = runRoomMemoryTool(r, 'room_memory.messages', { from: 1, to: 5 })
    expect(range).toContain('#1 [用户] 我们要做一个记账应用')
    expect(range).toContain('#5')
    expect(range).not.toContain('私有结果')
  })
  it('参数不对或没有这个工具 → 抛错', () => {
    expect(() => runRoomMemoryTool(r, 'room_memory.search', {})).toThrow()
    expect(() => runRoomMemoryTool(r, 'room_memory.messages', { from: 99 })).toThrow(/超出范围/)
    expect(() => runRoomMemoryTool(r, 'room_memory.delete', {})).toThrow(/没有这个群记忆工具/)
  })
  it('没有记忆时给明确的空结果', () => {
    expect(runRoomMemoryTool(room([]), 'room_memory.state', {})).toBe('本群还没有状态卡。')
    expect(runRoomMemoryTool(room([]), 'room_memory.decisions', {})).toBe('本群还没有记录决定。')
  })
  it('私有消息只对发起者可见', () => {
    expect(visibleTo(messages[3]!, 'b')).toBe(true)
    expect(visibleTo(messages[3]!, 'a')).toBe(false)
  })
})

describe('提示词窗口按字数取，并给一行目录', () => {
  const long = Array.from({ length: 40 }, (_, i) => msg(i, `第${i}条 ` + '内容'.repeat(200)))

  it('超出 6000 字预算的旧消息不带，计数正确', () => {
    const start = budgetStart(long, 0, 'a')
    expect(start).toBeGreaterThan(20)
    expect(start).toBeLessThan(40)
    expect(omittedCount(long, 0, start, 'a')).toBe(start)
  })
  it('至少保留最后一条', () => {
    const huge = [msg(1, 'x'.repeat(9000))]
    expect(budgetStart(huge, 0, 'a')).toBe(0)
  })
  it('新会话且有省略 → 提示词里有目录和查询方法，但没有状态卡正文', () => {
    const r = room(long, { memory: { state: { text: '目标：记账应用\n详细结论：非常长的秘密正文', updatedAt: 1 } } })
    const prompt = turnPrompt(r, member('a', 0))
    expect(prompt).toContain('本群有共享记忆')
    expect(prompt).toContain('room_memory.search')
    expect(prompt).toContain('状态卡：目标：记账应用')
    expect(prompt).not.toContain('非常长的秘密正文')
  })
  it('平时（会话还在、没漏）不加目录', () => {
    const r = room([msg(1, '你好'), msg(2, '在', { authorBotId: 'a' })], { memory: { decisions: [{ id: 'd', text: 'x', at: 1 }] } })
    expect(turnPrompt(r, member('a', 1))).not.toContain('本群有共享记忆')
    expect(memoryIndexBlock(r, { freshSession: false, omitted: 0, total: 2 })).toBe('')
  })
  it('别人的私有查询结果不进我的提示词', () => {
    const r = room([msg(1, '问题'), msg(2, '只给 B 看的结果', { author: 'Tool', privateTo: 'b', localOnly: true })])
    expect(turnPrompt(r, member('a', 0))).not.toContain('只给 B 看的结果')
    expect(turnPrompt(r, member('b', 0))).toContain('只给 B 看的结果')
  })
})
