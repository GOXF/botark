import { describe, expect, it } from 'vitest'
import { OlderHistoryEnds, oldestHarkId } from './olderHistory'

describe('GOXF: older Hark history end marker (2026-12-08)', () => {
  it('an end holds while the list still starts at the same message', () => {
    const e = new OlderHistoryEnds()
    expect(e.done('b:s', 'hark_a')).toBe(false)
    e.mark('b:s', 'hark_a')
    expect(e.done('b:s', 'hark_a')).toBe(true)
  })
  it('a newer snapshot window starting later lets scrolling up fetch again', () => {
    const e = new OlderHistoryEnds()
    e.mark('b:s', 'hark_first')
    expect(e.done('b:s', 'hark_u_later')).toBe(false)
  })
  it('other sessions are unaffected', () => {
    const e = new OlderHistoryEnds()
    e.mark('b:s1', 'hark_a')
    expect(e.done('b:s2', 'hark_a')).toBe(false)
  })
  it('oldest Hark id skips local rows', () => {
    expect(oldestHarkId([{ id: 'divider' }, { id: 'hark_u_x' }, { id: 'hark_y' }])).toBe('hark_u_x')
    expect(oldestHarkId([{ id: 'local' }])).toBeUndefined()
  })
})
