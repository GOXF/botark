import { describe, expect, it } from 'vitest'
import type { RoomMember } from './model'
import { joinHits, lastAnswerer, pickResponder, rankResponders, routeWords } from './roomRouting'

const member = (botId: string, name: string): RoomMember => ({ botId, name, accountId: botId, platform: 'meta-muse', cursor: 0 })
const coder = { member: member('a', 'Code Helper'), text: 'Code Helper 写代码、改 bug、TypeScript 和 React 前端' }
const writer = { member: member('b', '文案'), text: '文案 写公众号文章、润色标题和营销文案' }
const researcher = { member: member('c', 'Researcher'), text: 'Researcher 查资料、做调研、整理论文和数据' }
const all = [coder, writer, researcher]

describe('room routing', () => {
  it('splits Chinese into pairs and drops filler', () => {
    const words = routeWords('帮我改一下 React 组件')
    expect(words).toEqual(expect.arrayContaining(['react', '组件']))
    expect(words).not.toContain('一下')
    expect(words).not.toContain('帮我')
  })

  it('shows matched pairs as whole words', () => {
    expect(joinHits('给新品写一篇公众号文章', ['公众', '众号', '文章', 'react'])).toEqual(['公众号', '文章', 'react'])
    expect(pickResponder('给新品写一篇公众号文章，标题要吸引人', all)?.words).toEqual(['公众号文章', '标题'])
  })

  it('sends a message to the member whose description fits', () => {
    expect(pickResponder('这个 React 页面有个 bug，帮我改代码', all)?.member.botId).toBe('a')
    expect(pickResponder('给新品写一篇公众号文章，标题要吸引人', all)?.member.botId).toBe('b')
    expect(pickResponder('帮我调研一下竞品，整理成数据表', all)?.member.botId).toBe('c')
  })

  it('counts a plain mention of the name', () => {
    const pick = pickResponder('Researcher 你看下这个', all)
    expect(pick?.member.botId).toBe('c')
    expect(pick?.words[0]).toBe('Researcher')
  })

  it('keeps the old pick when nothing clearly wins', () => {
    expect(pickResponder('你好', all)).toBeUndefined()
    expect(pickResponder('写代码和写文章都要', [coder, writer])).toBeUndefined()
    expect(pickResponder('改 bug', [coder])).toBeUndefined()
  })

  it('leans to whoever answered the person last only as a tie-breaker', () => {
    expect(pickResponder('继续写代码', [coder, writer], 'b')).toBeUndefined()
    expect(pickResponder('标题再改改', [coder, writer], 'b')?.member.botId).toBe('b')
  })

  it('finds the member that answered the last human message', () => {
    const messages = [
      { id: '1', author: 'User', text: 'q' },
      { id: '2', author: '文案', authorBotId: 'b', text: 'a' },
      { id: '3', author: 'User', text: 'q2' }
    ]
    expect(lastAnswerer(messages, 2)).toBe('b')
    expect(lastAnswerer(messages, 3)).toBe('b')
    expect(lastAnswerer([{ id: '1', author: '甲', authorBotId: 'a', text: 'x' }], 1)).toBeUndefined()
  })
})

describe('GOXF #70: a member named without @', () => {
  it('needs no lead when only it was named', () => {
    expect(rankResponders('让码农写篇文章', [{ member: { botId: 'a', name: '码农', accountId: 'x', platform: 'dot', cursor: 0 }, text: '码农' }, { member: { botId: 'b', name: '文案', accountId: 'y', platform: 'dot', cursor: 0 }, text: '文案 写篇文章' }]).pick?.member.botId).toBe('a')
  })
})
