import { useEffect, useRef, type DragEvent, type RefObject } from 'react'

/** Distance from the list's top/bottom edge (px) where dragging starts to scroll it. */
export const EDGE_ZONE = 64
const MIN_SPEED = 3
const MAX_SPEED = 26

/**
 * Scroll speed (px per frame) for a pointer at `y` over a list spanning [top, bottom].
 * Negative scrolls up. Faster the closer to (or further past) the edge.
 */
export function edgeScrollSpeed(y: number, top: number, bottom: number): number {
  const zone = Math.min(EDGE_ZONE, (bottom - top) / 3)
  const ramp = (depth: number) => MIN_SPEED + (MAX_SPEED - MIN_SPEED) * Math.min(1, depth / zone) ** 2
  if (y < top + zone) return -ramp(top + zone - y)
  if (y > bottom - zone) return ramp(y - (bottom - zone))
  return 0
}

/** Upper half of a row inserts before it, lower half after it. */
export function slotFromPointer(y: number, rect: { top: number; height: number }): 'before' | 'after' {
  return y < rect.top + rect.height / 2 ? 'before' : 'after'
}

/**
 * While `active`, scroll `ref` when the pointer nears its edges during a native drag.
 * Listens on the document so the header/footer above and below the list also count.
 */
export function useEdgeAutoScroll(ref: RefObject<HTMLElement | null>, active: boolean) {
  const pointer = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!active) return
    let frame = 0
    const track = (e: globalThis.DragEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY }
    }
    const tick = () => {
      const el = ref.current
      const p = pointer.current
      if (el && p) {
        const rect = el.getBoundingClientRect()
        const inColumn = p.x >= rect.left - 24 && p.x <= rect.right + 24
        // Past the edge by more than a zone means the pointer left the sidebar: stop.
        const near = p.y > rect.top - EDGE_ZONE && p.y < rect.bottom + EDGE_ZONE
        const speed = inColumn && near ? edgeScrollSpeed(p.y, rect.top, rect.bottom) : 0
        if (speed) el.scrollTop += speed
      }
      frame = requestAnimationFrame(tick)
    }
    document.addEventListener('dragover', track, true)
    frame = requestAnimationFrame(tick)
    return () => {
      document.removeEventListener('dragover', track, true)
      cancelAnimationFrame(frame)
      pointer.current = null
    }
  }, [active, ref])
}

/** Drag image = a compact floating copy of the row, so it never hides the insertion line. */
export function setFloatingGhost(e: DragEvent<HTMLElement>, source: HTMLElement, maxWidth = 210) {
  const rect = source.getBoundingClientRect()
  const width = Math.min(rect.width, maxWidth)
  const wrap = document.createElement('div')
  wrap.style.cssText = 'position:fixed;top:-1000px;left:0;padding:10px;pointer-events:none'
  const ghost = source.cloneNode(true) as HTMLElement
  ghost.style.width = `${width}px`
  ghost.style.overflow = 'hidden'
  ghost.classList.add('rounded-xl', 'bg-surface', 'shadow-float', 'ring-1', 'ring-line')
  wrap.append(ghost)
  document.body.append(wrap)
  // Hold the card by its left part, slightly offset so the line under the pointer stays visible.
  const x = Math.min(e.clientX - rect.left, width - 12)
  e.dataTransfer.setDragImage(wrap, x + 10, 10 + rect.height / 2 - 6)
  requestAnimationFrame(() => wrap.remove())
}
