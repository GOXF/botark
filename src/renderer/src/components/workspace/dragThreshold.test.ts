import { describe, expect, it } from 'vitest'
import { CONVERSATION_DRAG_THRESHOLD_PX, createDragGesture, movedPastDragThreshold } from './dragThreshold'

describe('conversation row drag threshold', () => {
  it('ignores jitter under the threshold', () => {
    expect(CONVERSATION_DRAG_THRESHOLD_PX).toBeGreaterThanOrEqual(4)
    expect(movedPastDragThreshold({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false)
    expect(movedPastDragThreshold({ x: 0, y: 0 }, { x: 5, y: 0 })).toBe(true)
  })

  it('allows a drag only after the pointer strayed far enough', () => {
    const g = createDragGesture(5)
    g.press({ x: 10, y: 10 })
    g.move({ x: 12, y: 11 })
    expect(g.allowsDrag()).toBe(false)
    g.move({ x: 20, y: 10 })
    expect(g.allowsDrag()).toBe(true)
    // Coming back near the origin keeps the drag allowed for this press.
    g.move({ x: 10, y: 10 })
    expect(g.allowsDrag()).toBe(true)
  })

  it('a new press resets the gesture; no press allows the drag', () => {
    const g = createDragGesture(5)
    expect(g.allowsDrag()).toBe(true)
    g.press({ x: 0, y: 0 })
    g.move({ x: 9, y: 0 })
    g.press({ x: 0, y: 0 })
    expect(g.allowsDrag({ x: 1, y: 1 })).toBe(false)
    g.release()
    expect(g.allowsDrag()).toBe(true)
  })
})
