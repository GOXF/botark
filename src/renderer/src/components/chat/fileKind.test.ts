import { describe, expect, it } from 'vitest'
import { fileKind } from './fileKind'
import { isBlockedOpenName } from '@shared/goxfOpenFile'

describe('fileKind', () => {
  it('sorts by extension and mime', () => {
    expect(fileKind('att-monitor.html').kind).toBe('html')
    expect(fileKind('x', 'text/html; charset=utf-8').kind).toBe('html')
    expect(fileKind('周报.PDF').kind).toBe('pdf')
    expect(fileKind('notes.md').kind).toBe('markdown')
    expect(fileKind('data.json').kind).toBe('text')
    expect(fileKind('a.docx').kind).toBe('office')
    expect(fileKind('raw-logs.zip').kind).toBe('archive')
    expect(fileKind('blob.bin').kind).toBe('other')
    expect(fileKind('https://x.com/a/report.html?key=1').kind).toBe('html')
  })
  it('only html and pdf go full screen; office, archive and other are not previewable', () => {
    expect(fileKind('a.html').fullscreen && fileKind('a.pdf').fullscreen).toBe(true)
    expect(fileKind('a.md').fullscreen).toBe(false)
    expect(['a.docx', 'a.zip', 'a.bin'].map((n) => fileKind(n).previewable)).toEqual([false, false, false])
  })
})

describe('isBlockedOpenName', () => {
  it('refuses runnable files', () => {
    expect(isBlockedOpenName('setup.exe')).toBe(true)
    expect(isBlockedOpenName('run.BAT')).toBe(true)
    expect(isBlockedOpenName('page.html')).toBe(false)
    expect(isBlockedOpenName('a.zip')).toBe(false)
  })
})
