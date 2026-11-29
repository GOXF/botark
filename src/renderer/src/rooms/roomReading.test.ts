import { describe, expect, it } from 'vitest'
import type { RoomMessage } from './model'
import {
  dayBreaks,
  hiddenCount,
  isLongRoomReply,
  isOwnRoomMessage,
  livePhrase,
  replyTitle,
  roomArrivals
} from './roomReading'

const msg = (id: string, p: Partial<RoomMessage> = {}): RoomMessage => ({ id, author: 'User', text: id, ...p })
const bot = (id: string, p: Partial<RoomMessage> = {}) => msg(id, { author: '小助手', authorBotId: 'b1', ...p })

describe('room reading: window', () => {
  it('hides the oldest beyond the window', () => {
    expect(hiddenCount(100, 60)).toBe(40)
    expect(hiddenCount(30, 60)).toBe(0)
  })
  it('keeps a focused old message rendered', () => {
    expect(hiddenCount(100, 60, 10)).toBe(10)
    expect(hiddenCount(100, 60, 80)).toBe(40)
  })
})

describe('room reading: arrivals', () => {
  it('jumps to the user\'s own message', () => {
    const list = [bot('a'), msg('b')]
    expect(roomArrivals(list, 1, 'a')).toEqual({ own: true, others: 0 })
  })
  it('counts member replies but not notices', () => {
    const list = [msg('a'), bot('b'), msg('n', { notice: true }), bot('c')]
    expect(roomArrivals(list, 1, 'a')).toEqual({ own: false, others: 2 })
  })
  it('counts nothing when the tail did not change or messages were removed', () => {
    const list = [msg('a'), bot('b')]
    expect(roomArrivals(list, 2, 'b')).toEqual({ own: false, others: 0 })
    expect(roomArrivals(list, 3, 'x')).toEqual({ own: false, others: 0 })
  })
  it('a Slack relay or a handover is not the user\'s own', () => {
    expect(isOwnRoomMessage(msg('s', { author: 'Slack 小王' }))).toBe(false)
    expect(isOwnRoomMessage(msg('h', { handoff: { roomId: 'r', messageId: 'm' } }))).toBe(false)
    expect(isOwnRoomMessage(msg('u'))).toBe(true)
  })
})

describe('room reading: day dividers', () => {
  it('marks the first dated message of each day', () => {
    const d1 = new Date(2026, 10, 28, 23, 0).getTime()
    const d1b = new Date(2026, 10, 28, 23, 30).getTime()
    const d2 = new Date(2026, 10, 29, 8, 0).getTime()
    const list = [msg('x'), msg('a', { createdAt: d1 }), bot('b', { createdAt: d1b }), bot('c'), msg('d', { createdAt: d2 })]
    expect([...dayBreaks(list)]).toEqual(['a', 'd'])
  })
})

describe('room reading: long replies', () => {
  it('folds long or structured replies', () => {
    expect(isLongRoomReply('短回复')).toBe(false)
    expect(isLongRoomReply(`# 标题\n${'字'.repeat(400)}`)).toBe(true)
    expect(isLongRoomReply('字'.repeat(500))).toBe(false)
    expect(isLongRoomReply('字'.repeat(900))).toBe(true)
  })
  it('takes the first heading as title', () => {
    expect(replyTitle('前言\n## **周报** 汇总\n正文')).toBe('周报 汇总')
    expect(replyTitle('没有标题')).toBeUndefined()
  })
  it('puts the emoji before the live line', () => {
    expect(livePhrase({ line: '正在检查代码仓库。', emoji: '🔎' })).toBe('🔎 正在检查代码仓库。')
    expect(livePhrase({ emoji: '🔎' })).toBe('')
    expect(livePhrase(undefined)).toBe('')
  })
})
