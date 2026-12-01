import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { check, contrast, parseColor } from '../../../../scripts/goxf-contrast-check.mjs'

describe('design:contrast', () => {
  it('measures WCAG ratios, blending alpha onto the background', () => {
    expect(contrast(parseColor('#000000')!, parseColor('#ffffff')!)).toBeCloseTo(21, 0)
    expect(contrast(parseColor('rgb(0 0 0 / 0)')!, parseColor('#ffffff')!)).toBeCloseTo(1, 5)
  })

  it('fails a token that drops under its floor', () => {
    const css = "@theme {\n  --color-canvas: #ffffff;\n  --color-surface: #ffffff;\n  --color-ink: #cccccc;\n}\n:root[data-theme='dark'] {\n  --color-canvas: #000000;\n}\n"
    const { failures } = check(css)
    expect(failures.some((f) => f.startsWith('light: ink on canvas'))).toBe(true)
  })

  it('passes on the real tokens', () => {
    const css = readFileSync(new URL('./globals.css', import.meta.url), 'utf8')
    expect(check(css).failures).toEqual([])
  })
})
