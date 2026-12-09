import { describe, expect, it } from 'vitest'
import { cardReady, cardRows } from './HarkAskCard'

describe('GOXF: Hark card form (2026-12-07)', () => {
  const f = (id: string) => ({ id })
  it('expiry and cvv share a row; the rest keep their order', () => {
    const rows = cardRows([f('name'), f('number'), f('expiry'), f('cvv'), f('zip')]).map((r) => r.map((x) => x.id))
    expect(rows).toEqual([['name'], ['number'], ['expiry', 'cvv'], ['zip']])
  })
  it('without both, every field is its own row', () => {
    expect(cardRows([f('number'), f('cvc')]).map((r) => r.map((x) => x.id))).toEqual([['number'], ['cvc']])
  })
  it('saves only when every field is filled', () => {
    expect(cardReady([f('a'), f('b')], { a: '1', b: ' ' })).toBe(false)
    expect(cardReady([f('a'), f('b')], { a: '1', b: '2' })).toBe(true)
  })
})
