import { describe, expect, it } from 'vitest'
import { routeOf } from './useAccountAssign'

describe('routeOf', () => {
  it('maps the saved account proxy to the row route', () => {
    expect(routeOf(undefined)).toBe('default')
    expect(routeOf({ mode: 'system', hasPassword: false })).toBe('default')
    expect(routeOf({ mode: 'direct', hasPassword: false })).toBe('direct')
    expect(routeOf({ mode: 'socks5', host: '1.2.3.4', port: 1080, hasPassword: false })).toBe('manual')
  })
})
