import { describe, expect, it } from 'vitest'
import { roomRunStrip } from './roomRunStrip'

describe('GOXF #75 roomRunStrip', () => {
  it('idle room shows nothing', () => {
    expect(roomRunStrip({})).toBeUndefined()
    expect(roomRunStrip({ speaker: '' })).toBeUndefined()
  })

  it('running: who is writing; the #69 count only when given', () => {
    expect(roomRunStrip({ speaker: '文案' })).toEqual({ text: '@文案 正在写', resume: false })
    expect(roomRunStrip({ speaker: '文案', hops: { count: 3, limit: 20 } }))
      .toEqual({ text: '成员之间自动来回 3 / 20 次 · @文案 正在写', resume: false })
    expect(roomRunStrip({ speaker: 'A、B' })?.text).toBe('@A、@B 正在写')
  })

  it('paused: progress kept and who is next, with 继续', () => {
    expect(roomRunStrip({ speaker: '文案', paused: { at: 1, queued: 0, next: ['审稿'] } }))
      .toEqual({ text: '已暂停 · 进度已保留 · 下一位 @审稿', resume: true })
    expect(roomRunStrip({ paused: { at: 1, queued: 0 } })?.text).toBe('已暂停 · 进度已保留')
    expect(roomRunStrip({ paused: { at: 1, queued: 0, next: ['A', 'B'] } })?.text).toBe('已暂停 · 进度已保留 · 下一位 @A、@B')
  })

  it('paused with messages sent meanwhile: count them', () => {
    expect(roomRunStrip({ paused: { at: 1, queued: 1, next: ['审稿'] } }))
      .toEqual({ text: '已暂停 · 期间你发了 1 条，继续时转告', resume: true })
  })
})
