import { describe, expect, it } from 'vitest'
import { CdpRateLimiter, isAllowedUrl } from './cdpGuard'

describe('CdpRateLimiter (GX-021 频率限制)', () => {
  it('allows N per account per minute, then refuses until the window slides', () => {
    let t = 0
    const rl = new CdpRateLimiter({ perMinute: 2, backoffBaseMs: 1000, backoffMaxMs: 8000 }, () => t)
    expect(rl.take('a').ok).toBe(true)
    t = 10_000
    expect(rl.take('a').ok).toBe(true)
    t = 20_000
    const third = rl.take('a')
    expect(third).toEqual({ ok: false, reason: 'rate-limited', retryInMs: 40_000 })
    // another account is independent
    expect(rl.take('b').ok).toBe(true)
    t = 60_001
    expect(rl.take('a').ok).toBe(true)
  })

  it('backs off exponentially after failures, capped, and success resets it', () => {
    let t = 0
    const rl = new CdpRateLimiter({ perMinute: 100, backoffBaseMs: 1000, backoffMaxMs: 3000 }, () => t)
    expect(rl.fail('a')).toBe(1000)
    expect(rl.take('a')).toMatchObject({ ok: false, reason: 'backoff' })
    t = 1000
    expect(rl.take('a').ok).toBe(true)
    expect(rl.fail('a')).toBe(2000)
    expect(rl.fail('a')).toBe(3000)
    expect(rl.fail('a')).toBe(3000)
    rl.succeed('a')
    expect(rl.take('a').ok).toBe(true)
    expect(rl.fail('a')).toBe(1000)
  })
})

describe('isAllowedUrl (GX-021 只放行平台域名)', () => {
  const hosts = ['app.hark.com', '.hark.com']
  it('exact host and subdomains, https only', () => {
    expect(isAllowedUrl('https://app.hark.com/chat/x', hosts)).toBe(true)
    expect(isAllowedUrl('https://assets.hark.com/a.png', hosts)).toBe(true)
    expect(isAllowedUrl('http://app.hark.com/chat/x', hosts)).toBe(false)
    expect(isAllowedUrl('https://hark.com.evil.io/a', hosts)).toBe(false)
    expect(isAllowedUrl('https://evilhark.com/a', hosts)).toBe(false)
    expect(isAllowedUrl('https://user:pw@app.hark.com/', hosts)).toBe(false)
    expect(isAllowedUrl('javascript:alert(1)', hosts)).toBe(false)
    expect(isAllowedUrl('not a url', hosts)).toBe(false)
    expect(isAllowedUrl('https://hark.com/', hosts)).toBe(false)
  })
})
