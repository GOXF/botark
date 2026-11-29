/** Shown when Hark's status list says a project works but its stream has no line. */
export const HARK_BACKGROUND_LINE = '后台工作中…'

/**
 * GOXF: what one `projectHistory` frame says about the project's status line.
 * - waiting: a pending ask (code / sign-in / approval) wins: 「需要你：…」
 * - thinking: Hark's live line (empty text = keep what is shown)
 * - settle: the stream went quiet; fall back to the sidebar's「工作中」
 * - none: the frame carries no status
 */
export type HarkLiveReading =
  | { kind: 'waiting'; text: string }
  | { kind: 'thinking'; text: string }
  | { kind: 'settle' }
  | { kind: 'none' }

export function harkLiveReading(frame: {
  asks?: ReadonlyArray<{ prompt: string }>
  live?: { busy: boolean; text: string }
}): HarkLiveReading {
  const ask = frame.asks?.[0]
  if (ask) return { kind: 'waiting', text: `需要你：${ask.prompt}`.slice(0, 120) }
  if (frame.live?.busy) return { kind: 'thinking', text: frame.live.text.trim() }
  if (frame.live) return { kind: 'settle' }
  return { kind: 'none' }
}
