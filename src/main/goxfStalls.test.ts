import { describe, expect, it } from 'vitest'
import { minuteLine } from './goxfStalls'

const ms = (n: number) => n * 1e6

describe('perf.log minute line', () => {
  it('stays quiet for a smooth minute', () => {
    expect(minuteLine({ max: ms(120), p99: ms(40), mean: ms(11) }, { n: 3, ms: 30, maxMs: 15 })).toBeUndefined()
  })
  it('writes the numbers when the loop was late or a save was slow', () => {
    expect(minuteLine({ max: ms(2300), p99: ms(900), mean: ms(14) }, { n: 2, ms: 20, maxMs: 12 })).toBe(
      'loop max=2300ms p99=900ms mean=14ms saves n=2 total=20ms max=12ms'
    )
    expect(minuteLine({ max: ms(80), p99: ms(30), mean: ms(10) }, { n: 1, ms: 340, maxMs: 340 })).toContain('saves n=1 total=340ms max=340ms')
  })
})
