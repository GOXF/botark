/**
 * GOXF: a conversation row is both clickable and draggable. A few pixels of
 * hand jitter during a click must not turn it into a drag (which swallows the
 * click), so a drag only counts once the pointer has moved this far from where
 * the button went down.
 */
export const CONVERSATION_DRAG_THRESHOLD_PX = 5

export interface Point { x: number; y: number }

export function movedPastDragThreshold(from: Point, to: Point, threshold = CONVERSATION_DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= threshold
}

/**
 * Tracks the farthest the pointer has strayed since the last primary-button
 * press. `press` starts a gesture, `move` records a sample, `passed` answers
 * whether a drag should be allowed now.
 */
export function createDragGesture(threshold = CONVERSATION_DRAG_THRESHOLD_PX) {
  let origin: Point | undefined
  let passed = false
  return {
    press(at: Point) {
      origin = at
      passed = false
    },
    move(at: Point) {
      if (origin && !passed && movedPastDragThreshold(origin, at, threshold)) passed = true
    },
    release() {
      origin = undefined
      passed = false
    },
    /** No recorded press (e.g. keyboard or synthetic drag): allow it. */
    allowsDrag(at?: Point): boolean {
      if (!origin) return true
      if (at) this.move(at)
      return passed
    }
  }
}
