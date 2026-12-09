import { describe, expect, it } from 'vitest'
import type { CdpFetchRequest } from '@shared/cdpFallback'
import type { CdpScanResult } from '../cdpTypes'
import { HARK_CDP_SELECTORS, harkCdpModule, harkScanScript, pickHarkFiles, replyProbe } from './hark'

const req = (text: string, sessionId = 'proj_abc123'): CdpFetchRequest => ({
  platform: 'hark', accountId: 'a', sessionId, messageId: 'm1', text, mediaCount: 0
})

/** 一份假页面（不碰真站点）：只实现脚本用到的 querySelectorAll / textContent / 属性。 */
type FakeEl = {
  textContent?: string
  href?: string
  src?: string
  currentSrc?: string
  naturalWidth?: number
  attrs?: Record<string, string>
  children?: Record<string, FakeEl[]>
}
function el(e: FakeEl) {
  return {
    ...e,
    getAttribute: (name: string) => e.attrs?.[name] ?? null,
    querySelectorAll: (sel: string) => (e.children?.[sel] ?? []).map(el)
  }
}
function runScan(script: string, replies: FakeEl[] | 'none'): CdpScanResult {
  const document = {
    querySelectorAll: (sel: string) => (sel === HARK_CDP_SELECTORS.reply.join(',') && replies !== 'none' ? replies.map(el) : [])
  }
  return new Function('document', `return ${script}`)(document) as CdpScanResult
}

const FILE_SEL = HARK_CDP_SELECTORS.fileLink.join(',')
const IMG_SEL = HARK_CDP_SELECTORS.image.join(',')

describe('Hark CDP module (GX-021 样板)', () => {
  it('scan script is read-only: no clicks, input, submit, navigation or storage writes', () => {
    const src = harkScanScript('probe')
    for (const bad of ['.click(', 'dispatchEvent', 'submit', '.focus(', '.value =', 'location', 'localStorage', 'fetch(', 'XMLHttpRequest', 'scroll']) {
      expect(src).not.toContain(bad)
    }
  })

  it('scan on a page without replies reports not ready (selector failure)', () => {
    expect(runScan(harkScanScript(''), 'none')).toEqual({ ready: false, replies: 0, links: [] })
  })

  it('scan finds the reply matching the text and reads its links and big images only', () => {
    const replies: FakeEl[] = [
      { textContent: 'old reply', children: { [FILE_SEL]: [{ href: 'https://app.hark.com/files/old.pdf', textContent: 'old.pdf' }] } },
      {
        textContent: '落地页已生成：landing.html，请查收',
        children: {
          [FILE_SEL]: [{ href: 'https://app.hark.com/files/k1', textContent: 'landing.html', attrs: { download: 'landing.html' } }],
          [IMG_SEL]: [
            { src: 'https://assets.hark.com/shot.png', naturalWidth: 800, attrs: { alt: 'shot.png' } },
            { src: 'https://assets.hark.com/avatar.png', naturalWidth: 32 }
          ]
        }
      },
      { textContent: 'a later reply' }
    ]
    const scan = runScan(harkScanScript(replyProbe('落地页**已生成**：landing.html，请查收')), replies)
    expect(scan.ready).toBe(true)
    expect(scan.replies).toBe(3)
    expect(scan.links).toEqual([
      { href: 'https://app.hark.com/files/k1', text: 'landing.html', download: 'landing.html', kind: 'file' },
      { href: 'https://assets.hark.com/shot.png', text: 'shot.png', download: '', kind: 'image' }
    ])
  })

  it('pick prefers the files the reply names, de-dupes, and skips non-https', () => {
    const scan: CdpScanResult = { ready: true, links: [
      { href: 'https://app.hark.com/files/z', text: 'other.csv', kind: 'file' },
      { href: 'https://app.hark.com/files/k1', download: 'landing.html', kind: 'file' },
      { href: 'https://app.hark.com/files/k1', download: 'landing.html', kind: 'file' },
      { href: 'blob:https://app.hark.com/123', download: 'b.html', kind: 'file' },
      { href: 'https://assets.hark.com/pic.png', kind: 'image' }
    ] }
    expect(pickHarkFiles(scan, req('已生成 landing.html')).map((c) => c.name)).toEqual(['landing.html', 'other.csv', 'pic.png'])
  })

  it('when the named file is not on the page, take only file links (no stray pictures)', () => {
    const scan: CdpScanResult = { ready: true, links: [
      { href: 'https://app.hark.com/files/z', text: 'other.csv', kind: 'file' },
      { href: 'https://assets.hark.com/pic.png', kind: 'image' }
    ] }
    expect(pickHarkFiles(scan, req('已生成 report.pdf')).map((c) => c.name)).toEqual(['other.csv'])
  })

  it('page url only for a plain conversation id, always on app.hark.com', () => {
    expect(harkCdpModule.pageUrl(req('x'))).toBe('https://app.hark.com/chat/proj_abc123')
    expect(harkCdpModule.pageUrl(req('x', '../../evil'))).toBeUndefined()
    expect(harkCdpModule.pageUrl({ ...req('x'), sessionId: undefined })).toBeUndefined()
    expect(harkCdpModule.selectorsVersion).toBe(HARK_CDP_SELECTORS.version)
  })
})
