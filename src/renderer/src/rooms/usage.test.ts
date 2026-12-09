import { describe, expect, it } from 'vitest'
import {
  dailyCapReached, dayKey, formatWait, normalizeUsage, recordUsage, roundMinutesReached, todayTotals, usageLine
} from './usage'
import { roundCapRaise, roundCapText } from './roundCap'

const at = (d: number, h = 10) => new Date(2026, 11, d, h, 0).getTime()

describe('GOXF #77 group usage', () => {
  it('counts sends, waits and failures per member per day', () => {
    let u = recordUsage(undefined, 'g', { waitMs: 30_000 }, at(9))
    u = recordUsage(u, 'g', { waitMs: 50_000 }, at(9, 11))
    u = recordUsage(u, 'k', 'failed', at(9, 12))
    expect(todayTotals(u, at(9, 13))).toEqual({ sent: 2, failed: 1, avgWaitMs: 40_000 })
    expect(usageLine(todayTotals(u, at(9, 13)))).toBe('今天 2 条 · 平均等待 40 秒 · 失败 1')
  })

  it('starts a new day after midnight', () => {
    const u = recordUsage(recordUsage(undefined, 'g', { waitMs: 1000 }, at(9, 23)), 'g', { waitMs: 1000 }, at(10, 0))
    expect(u.map((d) => d.day)).toEqual([dayKey(at(9)), dayKey(at(10))])
    expect(todayTotals(u, at(10, 1)).sent).toBe(1)
  })

  it('keeps 30 days and reads old rooms without usage', () => {
    let u = recordUsage(undefined, 'g', { waitMs: 1 }, at(1))
    u = recordUsage(u, 'g', { waitMs: 1 }, new Date(2027, 0, 5).getTime())
    expect(u).toHaveLength(1)
    expect(normalizeUsage(undefined)).toBeUndefined()
    expect(normalizeUsage([{ day: 'bad', members: {} }, { day: dayKey(at(9)), members: { g: { sent: 3, waitMs: -1 } } }], at(9)))
      .toEqual([{ day: dayKey(at(9)), members: { g: { sent: 3, waitMs: 0, failed: 0 } } }])
  })

  it('stops at 本群每天 and 单轮最长', () => {
    let u: ReturnType<typeof recordUsage> | undefined
    for (let i = 0; i < 10; i++) u = recordUsage(u, 'g', { waitMs: 1 }, at(9))
    expect(dailyCapReached({ dailyCap: 10, usage: u }, at(9, 12))).toBe(true)
    expect(dailyCapReached({ dailyCap: 11, usage: u }, at(9, 12))).toBe(false)
    expect(dailyCapReached({ usage: u }, at(9, 12))).toBe(false)
    expect(dailyCapReached({ dailyCap: 10, usage: u }, at(10, 9))).toBe(false)
    expect(roundMinutesReached({ roundMinutes: 20 }, 0, 20 * 60_000)).toBe(true)
    expect(roundMinutesReached({ roundMinutes: 20 }, 0, 19 * 60_000)).toBe(false)
    expect(roundMinutesReached({}, 0, 1e9)).toBe(false)
  })

  it('words the card and its stepper by kind', () => {
    expect(roundCapText({ kind: 'daily', limit: 120 })).toBe('本群今天已发出 120 条（每天上限），已停下。')
    expect(roundCapText({ kind: 'minutes', limit: 20 })).toBe('这一轮已跑 20 分钟（单轮最长），已停下。')
    expect(roundCapRaise(120, 'daily')).toEqual({ min: 121, max: 2000, initial: 160 })
    expect(formatWait(72_000)).toBe('1 分 12 秒')
  })
})
