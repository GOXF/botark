/**
 * Long transcripts render off-screen rows lazily (content-visibility:auto), so their
 * heights are estimates until they paint. A smooth scroll toward a far row is aimed
 * at a stale position and lands short. Far jumps go instant, then re-center for a few
 * frames while the rows around the target paint and settle to their real height.
 */
const SETTLE_FRAMES = 12
const SETTLE_PX = 2

interface SettleDeps {
  /** Target row center minus scroll view center, in px. */
  offset: () => number
  /** Instantly re-center the target row. */
  align: () => void
  frame: (callback: () => void) => void
  maxFrames?: number
}

/** Re-aligns until the target holds still (two calm frames in a row) or the frame budget runs out. */
export function settleOnTarget({ offset, align, frame, maxFrames = SETTLE_FRAMES }: SettleDeps): void {
  let left = maxFrames
  let calm = 0
  const tick = () => {
    if (Math.abs(offset()) > SETTLE_PX) {
      calm = 0
      align()
    } else if (++calm >= 2) return
    if (--left > 0) frame(tick)
  }
  frame(tick)
}

/** Near rows are painted and can glide; anything further than a screen away jumps. */
export function isNearTarget(offsetPx: number, viewHeight: number): boolean {
  return Math.abs(offsetPx) <= viewHeight
}

function scrollParent(row: HTMLElement): HTMLElement | null {
  for (let el = row.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el)
    if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight) return el
  }
  return null
}

/** Scrolls a transcript row to the center of its scroll view and keeps it there once lazy rows paint. */
export function scrollRowToCenter(row: HTMLElement, reducedMotion: boolean): void {
  const view = scrollParent(row)
  const viewRect = () => view?.getBoundingClientRect() ?? { top: 0, height: window.innerHeight }
  const offset = () => {
    const r = row.getBoundingClientRect()
    const v = viewRect()
    return r.top + r.height / 2 - (v.top + v.height / 2)
  }
  const align = () => row.scrollIntoView({ block: 'center', behavior: 'instant' })
  if (!reducedMotion && isNearTarget(offset(), viewRect().height)) {
    row.scrollIntoView({ block: 'center', behavior: 'smooth' })
    return
  }
  align()
  settleOnTarget({ offset, align, frame: (cb) => requestAnimationFrame(cb) })
}

// The find input keeps keyboard focus while typing or stepping. Palette jumps focus the row.
export function revealTranscriptRow(row: HTMLElement): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  scrollRowToCenter(row, reducedMotion)
  if (!document.activeElement?.hasAttribute('data-transcript-search-input')) row.focus({ preventScroll: true })
  row.animate([
    { backgroundColor: 'var(--color-accent-50)', outline: '2px solid var(--color-accent-600)', offset: 0 },
    { backgroundColor: 'var(--color-accent-50)', outline: '2px solid var(--color-accent-600)', offset: reducedMotion ? 1 : 0.55 },
    { backgroundColor: 'transparent', outline: '2px solid transparent' }
  ], 1100)
}
