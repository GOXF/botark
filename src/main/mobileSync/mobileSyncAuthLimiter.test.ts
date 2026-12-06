import { describe, expect, it } from 'vitest'
import { AUTH_LIMIT_DEFAULTS, AuthFailureLimiter, normalizeIp } from './mobileSyncAuthLimiter'

describe('AuthFailureLimiter', () => {
  it('locks one IP for 5 minutes after 10 failures within a minute', () => {
    const lim = new AuthFailureLimiter()
    const t0 = 1_000_000
    for (let i = 0; i < 9; i++) lim.fail('1.2.3.4', t0 + i * 1000)
    expect(lim.retryAfterSec('1.2.3.4', t0 + 9_000)).toBe(0)
    lim.fail('1.2.3.4', t0 + 9_000)
    expect(lim.retryAfterSec('1.2.3.4', t0 + 9_000)).toBe(300)
    expect(lim.retryAfterSec('5.6.7.8', t0 + 9_000)).toBe(0)
    expect(lim.retryAfterSec('1.2.3.4', t0 + 9_000 + AUTH_LIMIT_DEFAULTS.lockMs)).toBe(0)
  })

  it('forgets failures older than the window', () => {
    const lim = new AuthFailureLimiter()
    for (let i = 0; i < 9; i++) lim.fail('1.2.3.4', i * 1000)
    lim.fail('1.2.3.4', 70_000)
    expect(lim.retryAfterSec('1.2.3.4', 70_000)).toBe(0)
  })

  it('locks everyone after 30 failures spread over many IPs (relay traffic is all 127.0.0.1 anyway)', () => {
    const lim = new AuthFailureLimiter()
    for (let i = 0; i < 30; i++) lim.fail(`10.0.0.${i}`, 5_000)
    expect(lim.retryAfterSec('192.168.1.9', 5_000)).toBe(300)
  })

  it('treats ::ffff: mapped addresses as the same IP and bounds tracked IPs', () => {
    expect(normalizeIp('::ffff:127.0.0.1')).toBe('127.0.0.1')
    expect(normalizeIp(undefined)).toBe('unknown')
    const lim = new AuthFailureLimiter({ maxTrackedIps: 4, maxGlobal: 1000 })
    for (let i = 0; i < 50; i++) lim.fail(`10.0.1.${i}`, 1000)
    for (let i = 0; i < 10; i++) lim.fail('::ffff:9.9.9.9', 1000)
    expect(lim.retryAfterSec('9.9.9.9', 1000)).toBe(300)
  })
})
