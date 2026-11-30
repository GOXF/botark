import { describe, expect, it } from 'vitest'
import { isNearTarget, settleOnTarget } from './transcriptFocus'

function frames() {
  const queue: Array<() => void> = []
  return {
    frame: (cb: () => void) => queue.push(cb),
    run(max = 100) {
      let n = 0
      while (queue.length && n++ < max) queue.shift()!()
      return n
    }
  }
}

describe('settleOnTarget', () => {
  it('re-aligns while lazy rows above the target paint and shift it', () => {
    // Each paint pushes the target down; re-centering zeroes it until painting stops.
    const shifts = [380, 140, 40, 0, 0, 0]
    let offset = 0
    let aligns = 0
    let tick = 0
    const f = frames()
    settleOnTarget({
      offset: () => (offset += shifts[Math.min(tick++, shifts.length - 1)]),
      align: () => {
        aligns++
        offset = 0
      },
      frame: f.frame
    })
    f.run()
    expect(aligns).toBe(3)
    expect(offset).toBe(0)
  })

  it('stops after two calm frames when nothing moves', () => {
    let aligns = 0
    const f = frames()
    settleOnTarget({ offset: () => 0, align: () => aligns++, frame: f.frame })
    expect(f.run()).toBe(2)
    expect(aligns).toBe(0)
  })

  it('gives up after the frame budget if the target never holds still', () => {
    let aligns = 0
    const f = frames()
    settleOnTarget({ offset: () => 50, align: () => aligns++, frame: f.frame, maxFrames: 5 })
    f.run()
    expect(aligns).toBe(5)
  })
})

describe('isNearTarget', () => {
  it('lets on-screen neighbours glide and jumps to far rows', () => {
    expect(isNearTarget(300, 800)).toBe(true)
    expect(isNearTarget(-800, 800)).toBe(true)
    expect(isNearTarget(5000, 800)).toBe(false)
  })
})
