/**
 * GOXF GX-021 (#85)：网页补充取数的风控与域名放行（纯逻辑，不碰 Electron，单测覆盖）。
 */

export interface RateLimitOptions {
  /** 同一账号每分钟最多打开几次网页。 */
  perMinute: number
  /** 第一次失败后等多久再试。 */
  backoffBaseMs: number
  /** 退避上限。 */
  backoffMaxMs: number
}

export const DEFAULT_RATE_LIMIT: RateLimitOptions = {
  perMinute: 2,
  backoffBaseMs: 2 * 60_000,
  backoffMaxMs: 60 * 60_000
}

export type RateDecision = { ok: true } | { ok: false; reason: 'rate-limited' | 'backoff'; retryInMs: number }

interface AccountState {
  hits: number[]
  failures: number
  blockedUntil: number
}

/** 每账号一分钟滑动窗口 + 失败指数退避（成功清零）。 */
export class CdpRateLimiter {
  private readonly accounts = new Map<string, AccountState>()
  constructor(private readonly opts: RateLimitOptions = DEFAULT_RATE_LIMIT, private readonly now: () => number = Date.now) {}

  private state(accountId: string): AccountState {
    let s = this.accounts.get(accountId)
    if (!s) {
      s = { hits: [], failures: 0, blockedUntil: 0 }
      this.accounts.set(accountId, s)
    }
    return s
  }

  /** 看能不能现在打开；能的话记一次。 */
  take(accountId: string): RateDecision {
    const t = this.now()
    const s = this.state(accountId)
    if (s.blockedUntil > t) return { ok: false, reason: 'backoff', retryInMs: s.blockedUntil - t }
    s.hits = s.hits.filter((h) => t - h < 60_000)
    if (s.hits.length >= Math.max(1, this.opts.perMinute)) {
      return { ok: false, reason: 'rate-limited', retryInMs: 60_000 - (t - s.hits[0]!) }
    }
    s.hits.push(t)
    return { ok: true }
  }

  succeed(accountId: string): void {
    const s = this.state(accountId)
    s.failures = 0
    s.blockedUntil = 0
  }

  /** 记一次失败，返回这次要退避多久。 */
  fail(accountId: string): number {
    const s = this.state(accountId)
    s.failures += 1
    const wait = Math.min(this.opts.backoffMaxMs, this.opts.backoffBaseMs * 2 ** (s.failures - 1))
    s.blockedUntil = this.now() + wait
    return wait
  }
}

/**
 * 只放行 https 且主机在名单里：'app.hark.com' 精确匹配，'.hark.com' 匹配它的子域（不含 hark.com 本身以外的同名后缀）。
 */
export function isAllowedUrl(raw: string, hosts: readonly string[]): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false
  const host = url.hostname.toLowerCase()
  return hosts.some((h) => {
    const rule = h.toLowerCase()
    return rule.startsWith('.') ? host.endsWith(rule) && host.length > rule.length : host === rule
  })
}
