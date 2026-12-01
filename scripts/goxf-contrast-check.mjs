#!/usr/bin/env node
/**
 * GOXF fork: text colour tokens must stay readable on the two page backgrounds, in light
 * and dark. Reads the tokens straight from globals.css (alpha colours are blended onto the
 * background first) and fails when a pair drops under its WCAG floor. Idea from
 * OpenMausBot's check-skin-contrast (Apache-2.0); this file is our own code.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const CSS = fileURLToPath(new URL('../src/renderer/src/styles/globals.css', import.meta.url))
const BACKGROUNDS = ['canvas', 'surface']
/** Body text 4.5:1; muted hints are small helper text kept at 3:1 (large-text floor). */
const TEXT = {
  ink: 4.5,
  'ink-secondary': 4.5,
  'ink-muted': 3,
  'accent-600': 3,
  'status-online-ink': 4.5,
  'status-busy-ink': 4.5,
  'status-attention-ink': 3,
  'status-offline-ink': 4.5,
  'status-error-ink': 4.5
}

export function tokens(block) {
  const out = {}
  for (const m of block.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

export function parseColor(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)
  if (hex) {
    const n = parseInt(hex[1], 16)
    return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: 1 }
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/i.exec(value)
  if (rgb) {
    const a = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4])
    return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a }
  }
  return undefined
}

const blend = (fg, bg) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a),
  g: fg.g * fg.a + bg.g * (1 - fg.a),
  b: fg.b * fg.a + bg.b * (1 - fg.a),
  a: 1
})
const lum = ({ r, g, b }) => {
  const c = [r, g, b].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
export function contrast(fg, bg) {
  const [a, b] = [lum(blend(fg, bg)), lum(bg)].sort((x, y) => y - x)
  return (a + 0.05) / (b + 0.05)
}

export function check(css) {
  const light = tokens(css.slice(css.indexOf('@theme'), css.indexOf("[data-theme='dark']")))
  const darkStart = css.indexOf("[data-theme='dark']")
  const dark = { ...light, ...tokens(css.slice(darkStart, css.indexOf('}', darkStart))) }
  const failures = []
  let pairs = 0
  for (const [theme, set] of [['light', light], ['dark', dark]]) {
    for (const bgName of BACKGROUNDS) {
      const bg = parseColor(set[bgName] ?? '')
      if (!bg) continue
      for (const [name, floor] of Object.entries(TEXT)) {
        const fg = parseColor(set[name] ?? '')
        if (!fg) continue
        pairs++
        const ratio = contrast(fg, bg)
        if (ratio < floor) failures.push(`${theme}: ${name} on ${bgName} = ${ratio.toFixed(2)}:1 (needs ${floor}:1)`)
      }
    }
  }
  return { pairs, failures }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { pairs, failures } = check(readFileSync(CSS, 'utf8'))
  if (failures.length) {
    console.error(`design:contrast FAILED — ${failures.length} of ${pairs} pairs\n  ${failures.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`design:contrast OK — ${pairs} text/background pairs`)
}
