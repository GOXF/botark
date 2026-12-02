import { describe, expect, it, vi } from 'vitest'
import { AdapterError } from './types'
import { ServiceDownWatch, isServiceDownText, raceServiceDown, serviceDownReason, serviceDownText } from './serviceDown'

describe('serviceDownReason', () => {
  it('keeps what the server said for a 5xx', () => {
    expect(serviceDownReason(new Error('egress.approvals: HTTP 502 service unavailable'))).toBe('HTTP 502 service unavailable')
    expect(serviceDownReason(new Error('chat.stream: HTTP 503'))).toBe('HTTP 503')
  })
  it('ignores other errors', () => {
    expect(serviceDownReason(new Error('chat.stream: HTTP 401 unauthorized'))).toBeUndefined()
    expect(serviceDownReason(new Error('Muse turn timed out'))).toBeUndefined()
  })
})

describe('serviceDownText', () => {
  it('is two sentences on two lines', () => {
    const text = serviceDownText('Muse', 'HTTP 502 service unavailable')
    expect(text.split('\n')).toEqual(['Muse 服务暂时不可用', 'Muse 那边说：HTTP 502 service unavailable'])
    expect(isServiceDownText(text)).toBe(true)
    expect(isServiceDownText('悟天Muse：' + text)).toBe(true)
    expect(isServiceDownText('已送达，但没有收到回复')).toBe(false)
  })
})

describe('ServiceDownWatch', () => {
  it('stops a quiet turn only while the server keeps failing', () => {
    let now = 0
    const watch = new ServiceDownWatch(() => now)
    watch.record('a', new Error('egress.approvals: HTTP 502 service unavailable'))
    now = 10_000
    expect(watch.stopReason('a', 0)).toBeUndefined()
    watch.record('a', new Error('egress.approvals: HTTP 502 service unavailable'))
    now = 46_000
    expect(watch.stopReason('a', 0)).toBeUndefined() // last failure 36 s ago: stale
    watch.record('a', new Error('egress.approvals: HTTP 502 service unavailable'))
    expect(watch.stopReason('a', 0)).toBe('HTTP 502 service unavailable')
    expect(watch.stopReason('a', 30_000)).toBeUndefined() // the turn showed activity recently
    watch.clear('a')
    expect(watch.stopReason('a', 0)).toBeUndefined()
  })
})

describe('raceServiceDown', () => {
  it('rejects with unavailable and stops the turn', async () => {
    vi.useFakeTimers()
    const watch = new ServiceDownWatch(() => Date.now())
    const stop = vi.fn()
    const turn = new Promise<string>(() => {})
    const raced = raceServiceDown(watch, 'a', () => 0, turn, stop)
    const caught = raced.catch((e: unknown) => e)
    vi.setSystemTime(60_000)
    watch.record('a', new Error('HTTP 502 service unavailable'))
    await vi.advanceTimersByTimeAsync(5000)
    const error = await caught
    expect(error).toBeInstanceOf(AdapterError)
    expect((error as AdapterError).code).toBe('unavailable')
    expect((error as AdapterError).reason).toBe('HTTP 502 service unavailable')
    expect(stop).toHaveBeenCalled()
    vi.useRealTimers()
  })
})
