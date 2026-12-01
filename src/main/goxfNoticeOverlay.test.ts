import { describe, expect, it, vi } from 'vitest'
vi.mock('electron', () => ({ ipcMain: { on: vi.fn() }, WebContentsView: class {} }))
import { noticeBounds } from './goxfNoticeOverlay'

describe('noticeBounds', () => {
  it('sits in the bottom-right corner, sized to the stack plus shadow room', () => {
    expect(noticeBounds({ width: 1920, height: 1000 }, 100)).toEqual({ x: 1540, y: 876, width: 380, height: 124 })
  })
  it('shrinks to 1px when nothing is shown, so the page underneath stays clickable', () => {
    expect(noticeBounds({ width: 1920, height: 1000 }, 0)).toEqual({ x: 1540, y: 999, width: 380, height: 1 })
  })
  it('never exceeds the window', () => {
    expect(noticeBounds({ width: 300, height: 80 }, 500)).toEqual({ x: 0, y: 0, width: 300, height: 80 })
  })
})
