import { describe, expect, it } from 'vitest'
import type { CollabRoom, RoomMessage } from './model'
import { HOUR_MS, cappedLine, cappedUntil, normalizeCapped, normalizeHourlyCap, splitByHourly } from './hourlyCap'

const now = new Date(2026, 11, 7, 15, 0).getTime()
const post = (botId: string, ago: number, extra: Partial<RoomMessage> = {}): RoomMessage =>
  ({ id: `${botId}-${ago}`, author: botId, authorBotId: botId, text: 'x', createdAt: now - ago, ...extra })
const room = (messages: RoomMessage[], hourlyCap?: number, coordinatorId?: string) =>
  ({ messages, hourlyCap, coordinatorId } as Pick<CollabRoom, 'hourlyCap' | 'messages' | 'coordinatorId'>)

describe('hourlyCap', () => {
  it('is off without a cap', () => {
    expect(splitByHourly(room([post('k', 1000), post('k', 2000)]), ['k'], now)).toEqual({ allowed: ['k'], capped: [] })
  })

  it('caps a member with N replies in the last 60 minutes and says when it frees up', () => {
    const r = room([post('k', 50 * 60_000), post('k', 10 * 60_000)], 2)
    expect(cappedUntil(r, 'k', now)).toBe(now - 50 * 60_000 + HOUR_MS)
    expect(splitByHourly(r, ['k', 'd'], now)).toEqual({ allowed: ['d'], capped: [{ botId: 'k', until: now + 10 * 60_000, cap: 2 }] })
  })

  it('ignores replies older than an hour, notices and local lines', () => {
    const r = room([post('k', HOUR_MS + 1), post('k', 5_000, { notice: true }), post('k', 6_000, { localOnly: true }), post('k', 7_000)], 2)
    expect(cappedUntil(r, 'k', now)).toBeUndefined()
  })

  it('never caps the coordinator', () => {
    expect(splitByHourly(room([post('c', 1000)], 1, 'c'), ['c'], now).allowed).toEqual(['c'])
  })

  it('normalizes stored values', () => {
    expect(normalizeHourlyCap(0)).toBe(1)
    expect(normalizeHourlyCap(999)).toBe(200)
    expect(normalizeHourlyCap('20')).toBeUndefined()
    expect(normalizeCapped([{ botId: 'k', until: 1, cap: 3 }, { botId: 2 }])).toEqual([{ botId: 'k', until: 1, cap: 3 }])
    expect(normalizeCapped([])).toBeUndefined()
  })

  it('writes the grey line', () => {
    expect(cappedLine('Kimi', 20, new Date(2026, 11, 7, 15, 41).getTime())).toEqual({ text: '@Kimi 这一小时已回 20 条（上限），没有转交', after: '15:41 后恢复' })
  })
})
