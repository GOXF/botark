import { describe, expect, it } from 'vitest'
import { edgeScrollSpeed, slotFromPointer } from './sidebarDnd'

describe('edgeScrollSpeed', () => {
  it('is zero in the middle', () => {
    expect(edgeScrollSpeed(300, 0, 600)).toBe(0)
  })
  it('scrolls up near the top and faster at the edge', () => {
    const slow = edgeScrollSpeed(60, 0, 600)
    const fast = edgeScrollSpeed(2, 0, 600)
    expect(slow).toBeLessThan(0)
    expect(fast).toBeLessThan(slow)
  })
  it('scrolls down near the bottom, capped past the edge', () => {
    expect(edgeScrollSpeed(560, 0, 600)).toBeGreaterThan(0)
    expect(edgeScrollSpeed(700, 0, 600)).toBe(edgeScrollSpeed(600, 0, 600))
  })
  it('shrinks the zone for short lists', () => {
    expect(edgeScrollSpeed(50, 0, 120)).toBe(0)
  })
})

describe('slotFromPointer', () => {
  it('splits a row at its middle', () => {
    expect(slotFromPointer(109, { top: 100, height: 20 })).toBe('before')
    expect(slotFromPointer(111, { top: 100, height: 20 })).toBe('after')
  })
})
