import { describe, expect, it } from 'vitest'
import type { PlatformId } from '@adapters/types'
import { turnFrameKey, turnPrompt, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import { CREDIT_RULE, HISTORY_CHARS, SHORT_REPLY_RULE, charCount, clipLong, historyLines } from './roomPrompt'

const member = (name: string, platform: PlatformId = 'meta-muse'): RoomMember =>
  ({ botId: name, accountId: name, platform, name, cursor: 0 })
const roster = [member('总控', 'grok'), member('知识库员', 'hark'), member('发版员')]
const room = (messages: RoomMessage[], extra: Partial<CollabRoom> = {}): CollabRoom =>
  ({ id: 'r', title: '飞鸽测试群', members: roster, messages, mode: 'auto', limit: 6, brief: '', ...extra })
const long = (n: number, fill = '步') => fill.repeat(n)

describe('写法 B frame', () => {
  it.each(['hark', 'meta-muse', 'grok', 'dot', 'gemini'] as PlatformId[])('is the same structure on %s', (platform) => {
    const self = { ...member('知识库员', platform) }
    const ask: RoomMessage = { id: 'q', author: 'User', text: 'PR 检查现在打包几个平台？' }
    const prompt = turnPrompt(room([ask], { members: [roster[0]!, self, roster[2]!] }), self, ask)
    const parts = prompt.split('\n\n')
    expect(parts[0]).toBe('这是一个多人协作群「飞鸽测试群」。成员：@总控、@知识库员、@发版员，还有人类用户。你是 @知识库员，大家都能看到群里的聊天记录。')
    expect(prompt).toContain(SHORT_REPLY_RULE)
    expect(prompt).toContain('别人做的事要点名是谁做的，不要说成是你做的。')
    expect(prompt).toContain('最近聊天（较长的消息只保留开头）：\n[User] PR 检查现在打包几个平台？')
    expect(parts.at(-1)).toBe('请回复用户最后这条消息。')
    expect(prompt).not.toMatch(/Please help|User request|Collaboration room|Human brief|Recent discussion|Members:/)
  })

  it('names the teammate whose post assigned the turn', () => {
    const ask: RoomMessage = { id: 'q', author: 'User', text: '查一下' }
    const assign: RoomMessage = { id: 'a', author: '总控', authorBotId: '总控', text: '@发版员 请核对 CI' }
    expect(turnPrompt(room([ask, assign]), roster[2]!, assign).split('\n\n').at(-1)).toBe('请回复 @总控 最后这条消息。')
  })

  it('the 总控 seat uses the same frame with the member descriptions', () => {
    const ask: RoomMessage = { id: 'q', author: 'User', text: '大家分工一下' }
    const prompt = turnPrompt(room([ask]), roster[0]!, ask, { seat: 'coordinator', why: '这件事需要多位成员', profiles: { 发版员: '打包发版' } })
    expect(prompt.split('\n\n')[0]).toBe('这是一个多人协作群「飞鸽测试群」。成员：@知识库员、@发版员（打包发版），还有人类用户。你是总控 @总控，大家都能看到群里的聊天记录。')
    expect(prompt).toContain(SHORT_REPLY_RULE + CREDIT_RULE)
    expect(prompt).toContain('这条消息交给你：这件事需要多位成员。')
    expect(prompt).toContain('[User] 大家分工一下')
    expect(prompt.split('\n\n').at(-1)).toBe('请回复用户最后这条消息。')
  })
})

describe('长文压缩', () => {
  it('keeps the first 300 字 and says how long the whole was', () => {
    const text = '结论：已改为只打 Windows。' + long(2400 - 17)
    expect(charCount(text)).toBe(2400)
    const clipped = clipLong(text)
    expect(clipped.endsWith('……（全文 2400 字，已省略）')).toBe(true)
    expect(clipped.startsWith('结论：已改为只打 Windows。')).toBe(true)
    expect(charCount(clipped.replace('……（全文 2400 字，已省略）', ''))).toBe(300)
    expect(clipLong(long(300))).toBe(long(300))
  })

  it('counts 字 as characters, not UTF-16 units', () => {
    expect(clipLong('😀'.repeat(301)).endsWith('（全文 301 字，已省略）')).toBe(true)
  })

  it('cuts a teammate’s long reply in a member prompt but keeps the person’s request whole', () => {
    const report: RoomMessage = { id: 'r1', author: '发版员', authorBotId: '发版员', text: '已核对 CI 配置。' + long(2390) }
    const ask: RoomMessage = { id: 'q', author: 'User', text: '请把下面整段需求看完：' + long(500, '求') }
    const prompt = turnPrompt(room([report, ask]), roster[1]!, ask)
    expect(prompt).toContain('[发版员] 已核对 CI 配置。')
    expect(prompt).toContain('……（全文 2400 字，已省略）')
    expect(prompt).toContain(ask.text)
    expect(prompt).not.toContain(long(400))
  })
})

describe('总长上限', () => {
  it('keeps the newest messages under the cap and drops the oldest', () => {
    const messages: RoomMessage[] = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, author: `成员${i}`, authorBotId: `b${i}`, text: `第${i}条` + long(1000) }))
    const lines = historyLines({ messages, focusIds: new Set() })
    expect(charCount(lines.join('\n'))).toBeLessThanOrEqual(HISTORY_CHARS)
    expect(lines.at(-1)).toContain('[成员29] 第29条')
    expect(lines.some((l) => l.includes('[成员0] '))).toBe(false)
    expect(lines.every((l) => l.includes('（全文 1003 字，已省略）') || l.includes('（全文 1004 字，已省略）'))).toBe(true)
  })

  it('a huge request alone is cut to the cap too', () => {
    const ask: RoomMessage = { id: 'q', author: 'User', text: long(20_000) }
    const lines = historyLines({ messages: [ask], focusIds: new Set(['q']) })
    expect(charCount(lines.join('\n'))).toBeLessThanOrEqual(HISTORY_CHARS + 30)
    expect(lines[0]).toContain('（全文 20000 字，已省略）')
  })

  it('the whole member prompt stays bounded with a long history', () => {
    const messages: RoomMessage[] = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, author: '发版员', authorBotId: '发版员', text: long(3000) }))
    const ask: RoomMessage = { id: 'q', author: 'User', text: '总结一下' }
    const prompt = turnPrompt(room([...messages, ask]), roster[1]!, ask)
    expect(charCount(prompt)).toBeLessThan(HISTORY_CHARS + 1500)
  })
})

describe('群公告', () => {
  it('goes right after the member list in every member’s and the 总控’s prompt', () => {
    const ask: RoomMessage = { id: 'q', author: 'User', text: '开始' }
    const r = room([ask], { announcement: '  先只打 Windows 包，其他平台以后再说。 ' })
    for (const m of roster) {
      const parts = turnPrompt(r, m, ask).split('\n\n')
      expect(parts[1]).toBe('群公告：先只打 Windows 包，其他平台以后再说。')
    }
    const seat = turnPrompt(r, roster[0]!, ask, { seat: 'backup', why: '用户点名找总控' }).split('\n\n')
    expect(seat[0]).toContain('你是备用总控 @总控')
    expect(seat[1]).toBe('群公告：先只打 Windows 包，其他平台以后再说。')
  })

  it('is left out when blank', () => {
    const ask: RoomMessage = { id: 'q', author: 'User', text: '开始' }
    expect(turnPrompt(room([ask], { announcement: '   ' }), roster[1]!, ask)).not.toContain('群公告')
  })
})

describe('later turns in the same session (增量)', () => {
  const ask: RoomMessage = { id: 'q', author: 'User', text: '查一下 CI' }
  const reply: RoomMessage = { id: 'p', author: '发版员', authorBotId: '发版员', text: '已查，两个平台' }
  const next: RoomMessage = { id: 'n', author: 'User', text: '@发版员 那 macOS 呢？' }
  const base = room([ask, reply, next])
  const seen = (r: CollabRoom, m: RoomMember, cursor: number): RoomMember => ({ ...m, sessionId: 's', cursor, frameKey: turnFrameKey(r, m) })

  it('sends only the reminder and the messages since the member last spoke', () => {
    const self = seen(base, roster[2]!, 2)
    const prompt = turnPrompt({ ...base, members: [roster[0]!, roster[1]!, self] }, self, next)
    expect(prompt.split('\n\n')).toEqual([
      '（群「飞鸽测试群」继续，成员和规则同前：简短回复，第一句给结论。）',
      '你上次发言后的新消息（较长的消息只保留开头）：\n[User] @发版员 那 macOS 呢？',
      '请回复用户最后这条消息。'
    ])
    expect(prompt).not.toContain('成员：')
    expect(prompt).not.toContain('[HANDOFF]')
  })

  it.each([
    ['the announcement', { announcement: '今天只看 Windows' }],
    ['the roster', { members: [roster[0]!, roster[2]!] }],
    ['the title', { title: '新群名' }]
  ] as const)('sends the full frame again when %s changes', (_, change) => {
    const self = seen(base, roster[2]!, 2)
    const changed = { ...base, ...change }
    const members = (changed.members ?? base.members).map((m) => m.botId === self.botId ? self : m)
    expect(turnPrompt({ ...changed, members }, self, next)).toContain('这是一个多人协作群')
  })

  it('sends the full frame on a fresh session', () => {
    const self = { ...seen(base, roster[2]!, 2), cursor: 0 }
    expect(turnPrompt(base, self, next)).toContain('这是一个多人协作群')
  })

  it('the 总控 seat keys its frame separately', () => {
    const self = seen(base, roster[0]!, 2)
    const seat = { seat: 'coordinator' as const, why: '没人被点名' }
    expect(turnPrompt({ ...base, members: [self, roster[1]!, roster[2]!] }, self, next, seat)).toContain('这是一个多人协作群')
    const seatSeen = { ...self, frameKey: turnFrameKey(base, self, seat) }
    const prompt = turnPrompt({ ...base, members: [seatSeen, roster[1]!, roster[2]!] }, seatSeen, next, seat)
    expect(prompt.split('\n\n').slice(0, 2)).toEqual(['（群「飞鸽测试群」继续，成员和规则同前：简短回复，第一句给结论。）', '这条消息交给你：没人被点名。'])
  })
})
