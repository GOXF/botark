import { describe, expect, it } from 'vitest'
import { createLatestGate, highlightedHarkSession, runLatest } from './harkSwitch'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('Hark project switch', () => {
  it('a later click supersedes an earlier one that finishes afterwards', async () => {
    const gate = createLatestGate()
    const a = deferred<string>()
    const b = deferred<string>()
    const first = runLatest(gate, () => a.promise)
    const second = runLatest(gate, () => b.promise)
    b.resolve('b')
    a.resolve('a')
    expect(await second).toEqual({ stale: false, ok: true, value: 'b' })
    expect(await first).toEqual({ stale: true })
  })

  it('drops a stale failure but reports the latest one', async () => {
    const gate = createLatestGate()
    const a = deferred<void>()
    const first = runLatest(gate, () => a.promise)
    const second = runLatest(gate, () => Promise.reject(new Error('boom')))
    a.reject(new Error('old'))
    expect(await first).toEqual({ stale: true })
    const latest = await second
    expect(latest.stale).toBe(false)
    if (!latest.stale) expect(latest.ok).toBe(false)
  })

  it('a single request settles normally', async () => {
    const gate = createLatestGate()
    expect(await runLatest(gate, async () => 1)).toEqual({ stale: false, ok: true, value: 1 })
  })

  it('tokens only stay latest until the next begin', () => {
    const gate = createLatestGate()
    const t1 = gate.begin()
    expect(gate.isLatest(t1)).toBe(true)
    const t2 = gate.begin()
    expect(gate.isLatest(t1)).toBe(false)
    expect(gate.isLatest(t2)).toBe(true)
  })

  it('highlights the clicked row while it loads, then the active session', () => {
    expect(highlightedHarkSession('p2', 'p1')).toBe('p2')
    expect(highlightedHarkSession(undefined, 'p1')).toBe('p1')
  })
})
