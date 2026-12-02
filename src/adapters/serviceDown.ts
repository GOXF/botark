import { AdapterError } from './types'

/**
 * GOXF: a platform's own server is down (HTTP 5xx). The message shows two
 * sentences: what happened in plain words, then what the platform itself said.
 */

export const SERVICE_DOWN_GRACE_MS = 45_000
export const SERVICE_DOWN_FRESH_MS = 20_000

const SERVER_ERROR_RE = /\bHTTP\s+(5\d\d)\b\s*(.*)$/i

/** The platform's own words for a 5xx ("HTTP 502 service unavailable"), or undefined for anything else. */
export function serviceDownReason(error: unknown): string | undefined {
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const line = text.split('\n').find((l) => SERVER_ERROR_RE.test(l))
  const match = line?.match(SERVER_ERROR_RE)
  if (!match) return undefined
  const detail = (match[2] ?? '').trim().replace(/^[:：\s]+/, '').slice(0, 160)
  return detail ? `HTTP ${match[1]} ${detail}` : `HTTP ${match[1]}`
}

/** 「Muse 服务暂时不可用」 */
export function serviceDownHeadline(platform: string): string {
  return `${platform} 服务暂时不可用`
}

/** 「Muse 那边说：HTTP 502 service unavailable」 */
export function serviceDownDetail(platform: string, reason: string): string {
  return `${platform} 那边说：${reason}`
}

/** True for a message built by serviceDownText. */
export function isServiceDownText(text: string): boolean {
  return /服务暂时不可用\n.+那边说：/.test(text)
}

/** Both sentences on their own lines. */
export function serviceDownText(platform: string, reason: string): string {
  return `${serviceDownHeadline(platform)}\n${serviceDownDetail(platform, reason)}`
}

/**
 * Remembers each account's latest 5xx from background calls (approvals poll),
 * so a turn that hears nothing can stop early instead of waiting ten minutes.
 */
export class ServiceDownWatch {
  private readonly last = new Map<string, { reason: string; at: number }>()

  constructor(private readonly now: () => number = Date.now) {}

  record(accountId: string, error: unknown): void {
    const reason = serviceDownReason(error)
    if (reason) this.last.set(accountId, { reason, at: this.now() })
  }

  clear(accountId: string): void {
    this.last.delete(accountId)
  }

  /**
   * The reason to stop a turn now: nothing came back for the grace period
   * since the later of start and last activity, and the server failed recently.
   */
  stopReason(accountId: string, quietSince: number): string | undefined {
    const seen = this.last.get(accountId)
    const now = this.now()
    if (!seen || now - seen.at > SERVICE_DOWN_FRESH_MS) return undefined
    return now - quietSince >= SERVICE_DOWN_GRACE_MS ? seen.reason : undefined
  }
}

/** Run a turn, but reject with `unavailable` once the watch says the server is down and the turn went quiet. */
export function raceServiceDown<T>(
  watch: ServiceDownWatch,
  accountId: string,
  quietSince: () => number,
  turn: Promise<T>,
  stop: () => void,
  platform = 'Muse',
  everyMs = 5000
): Promise<T> {
  let timer: ReturnType<typeof setInterval> | undefined
  const down = new Promise<never>((_, reject) => {
    timer = setInterval(() => {
      const reason = watch.stopReason(accountId, quietSince())
      if (!reason) return
      stop()
      reject(new AdapterError('unavailable', serviceDownHeadline(platform), reason))
    }, everyMs)
  })
  return Promise.race([turn, down]).finally(() => clearInterval(timer))
}
