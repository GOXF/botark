import type { ExternalErrorCode } from '@shared/externalAgents'

/** An error whose message is safe to show in the renderer (no secrets, no upstream body). */
export class ExternalRunError extends Error {
  readonly code: ExternalErrorCode
  constructor(code: ExternalErrorCode, message: string) {
    super(message)
    this.name = 'ExternalRunError'
    this.code = code
  }
}

/**
 * Remove every occurrence of the given secrets (and their Bearer form) from a
 * text. Used on every error message that may have touched the key, as a second
 * line of defence after never building messages from request data.
 */
export function redactSecrets(text: string, secrets: ReadonlyArray<string | undefined>): string {
  let out = text
  for (const secret of secrets) {
    if (!secret || secret.length < 4) continue
    out = out.split(secret).join('***')
  }
  return out.replace(/Bearer\s+[^\s"']+/gi, 'Bearer ***')
}

/** Keep the tail end readable: first `max` chars plus a marker. */
export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max) + `…（已截断，共 ${text.length} 字）`
}

/**
 * Combine the caller's cancel signal with a turn timeout. `reason()` tells the
 * two apart after an abort so errors read 「超时」 vs 「已取消」.
 */
export function turnSignal(signal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort(new ExternalRunError('timeout', `外部成员超时（${Math.round(timeoutMs / 1000)} 秒）`))
  }, timeoutMs)
  const onAbort = () => controller.abort(new ExternalRunError('cancelled', '已取消'))
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    /** The ExternalRunError explaining why the turn stopped. */
    reason: (): ExternalRunError =>
      controller.signal.reason instanceof ExternalRunError
        ? controller.signal.reason
        : new ExternalRunError('cancelled', '已取消'),
    dispose: () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }
}

/** Error text crossing IPC keeps its code: `[external:<code>] message`. Unknown errors lose their text. */
export function encodeIpcError(error: unknown): Error {
  if (error instanceof ExternalRunError) return new Error(`[external:${error.code}] ${error.message}`)
  return new Error('[external:network] 外部成员运行失败')
}
