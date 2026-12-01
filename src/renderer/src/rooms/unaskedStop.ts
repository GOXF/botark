/**
 * GOXF: a platform may end a turn by itself with only "Aborted" / "request aborted" /
 * "context canceled" (its own timeout, a page reload, a dropped stream). The person did
 * not press 停止, so the room must not read like they did: say it was cut off on the
 * platform's side, keep the platform's own words, and leave 再发一次 to them.
 */
const SAID_CHARS = 120
const ABORT_WORDS = /\b(?:abort(?:ed)?|cancel(?:l)?ed|canceled|context canceled|operation was aborted)\b|已中止|已取消/iu

export function looksLikeAbort(error: unknown): boolean {
  if (error instanceof Error && error.name === 'AbortError') return true
  const text = error instanceof Error ? error.message : String(error ?? '')
  return ABORT_WORDS.test(text)
}

/** The words a member's failure shows when nobody in BotArk asked it to stop. */
export function unaskedStopText(error: unknown): string {
  const said = (error instanceof Error ? error.message : String(error ?? '')).replace(/\s+/g, ' ').trim().slice(0, SAID_CHARS)
  return said ? `回复在平台那边被中断了（不是你点的停止）。平台原话：${said}` : '回复在平台那边被中断了（不是你点的停止）'
}

/** Message for a turn error: plain when it is a real error, explained when it is an unasked stop. */
export function turnErrorText(error: unknown, stoppedByUser: boolean): string {
  if (!stoppedByUser && looksLikeAbort(error)) return unaskedStopText(error)
  return error instanceof Error ? error.message : String(error)
}
