import { describe, expect, it } from 'vitest'
import { withTimeout } from './goxfTimeout'

describe('withTimeout', () => {
  it('returns the value when it settles in time', async () => {
    expect(await withTimeout(Promise.resolve(5), 50, 0)).toEqual({ value: 5, timedOut: false })
  })
  it('returns the fallback when the promise never settles', async () => {
    expect(await withTimeout(new Promise<number>(() => undefined), 20, 0)).toEqual({ value: 0, timedOut: true })
  })
  it('returns the fallback when the promise rejects', async () => {
    expect(await withTimeout(Promise.reject(new Error('x')), 50, null)).toEqual({ value: null, timedOut: false })
  })
})
