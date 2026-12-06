/**
 * #95 加固: failed pairing-code / device-token checks are counted per source IP and globally.
 * Relay traffic (frpc) always arrives from 127.0.0.1, so the global counter is what bounds an
 * attacker coming through the relay domain. Successes are not counted.
 *
 * Numbers (PR #95 正文): per IP 10 failures / 60 s → locked 5 min; all sources 30 failures / 60 s →
 * locked 5 min. While locked, only pairing (POST /api/mobile/v1/pair) gets 429 with Retry-After;
 * paired devices with a valid token (Bearer / query / WebSocket) keep working, bad tokens get 401.
 */
export interface AuthLimiterOptions {
  windowMs: number
  maxPerIp: number
  maxGlobal: number
  lockMs: number
  /** Cap on tracked IPs so a spray of addresses cannot grow memory without bound. */
  maxTrackedIps: number
}

export const AUTH_LIMIT_DEFAULTS: AuthLimiterOptions = {
  windowMs: 60_000,
  maxPerIp: 10,
  maxGlobal: 30,
  lockMs: 5 * 60_000,
  maxTrackedIps: 1024
}

export const AUTH_LOCKED_MESSAGE = '验证失败次数过多，请稍后再试'

interface Bucket {
  failures: number[]
  lockedUntil: number
}

function freshBucket(): Bucket {
  return { failures: [], lockedUntil: 0 }
}

export function normalizeIp(raw: string | undefined | null): string {
  const ip = (raw ?? '').trim()
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip || 'unknown'
}

export class AuthFailureLimiter {
  private readonly opts: AuthLimiterOptions
  private readonly perIp = new Map<string, Bucket>()
  private readonly global = freshBucket()

  constructor(opts: Partial<AuthLimiterOptions> = {}) {
    this.opts = { ...AUTH_LIMIT_DEFAULTS, ...opts }
  }

  /** Seconds until this source may try again; 0 = not locked. */
  retryAfterSec(rawIp: string | undefined | null, now: number = Date.now()): number {
    const until = Math.max(this.global.lockedUntil, this.perIp.get(normalizeIp(rawIp))?.lockedUntil ?? 0)
    return until > now ? Math.ceil((until - now) / 1000) : 0
  }

  /** Record one failed check from this source. */
  fail(rawIp: string | undefined | null, now: number = Date.now()): void {
    const ip = normalizeIp(rawIp)
    let bucket = this.perIp.get(ip)
    if (!bucket) {
      if (this.perIp.size >= this.opts.maxTrackedIps) this.prune(now)
      bucket = freshBucket()
      this.perIp.set(ip, bucket)
    }
    this.bump(bucket, this.opts.maxPerIp, now)
    this.bump(this.global, this.opts.maxGlobal, now)
  }

  private bump(bucket: Bucket, max: number, now: number): void {
    bucket.failures = bucket.failures.filter((t) => now - t < this.opts.windowMs)
    bucket.failures.push(now)
    if (bucket.failures.length >= max) {
      bucket.lockedUntil = now + this.opts.lockMs
      bucket.failures = []
    }
  }

  private prune(now: number): void {
    for (const [ip, b] of this.perIp) {
      if (b.lockedUntil <= now && b.failures.every((t) => now - t >= this.opts.windowMs)) this.perIp.delete(ip)
    }
    // Still full (everything recent): drop the oldest entry; the global counter still applies.
    if (this.perIp.size >= this.opts.maxTrackedIps) {
      const first = this.perIp.keys().next().value
      if (first !== undefined) this.perIp.delete(first)
    }
  }
}
