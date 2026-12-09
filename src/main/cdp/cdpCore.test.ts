import { describe, expect, it } from 'vitest'
import type { CdpFetchRequest } from '@shared/cdpFallback'
import { createCdpFetcher, type CdpCoreDeps } from './cdpCore'
import { CdpRateLimiter } from './cdpGuard'
import type { CdpPage, CdpPlatformModule, CdpScanResult } from './cdpTypes'

/** 假平台：不碰任何真站点，页面和下载都是假的。 */
const fakeModule: CdpPlatformModule = {
  platform: 'fake',
  selectorsVersion: 'fake/1',
  pageHosts: ['web.fake.test'],
  fileHosts: ['files.fake.test'],
  pageUrl: (req) => (req.sessionId ? `https://web.fake.test/c/${req.sessionId}` : undefined),
  scanScript: () => 'SCAN',
  pick: (scan) => scan.links.map((l) => ({ url: l.href, name: l.download || 'f.bin', kind: l.kind }))
}

const req = (over: Partial<CdpFetchRequest> = {}): CdpFetchRequest => ({
  platform: 'fake', accountId: 'acc', sessionId: 's1', messageId: `m${Math.random()}`,
  text: '已生成 landing.html，请查收', mediaCount: 0, ...over
})

function harness(opts: {
  scan?: (n: number) => CdpScanResult | Error | undefined
  download?: (url: string) => Uint8Array | Error
  enabled?: boolean
  perMinute?: number
  openFails?: boolean
} = {}) {
  let t = 0
  const logs: string[] = []
  const loaded: string[] = []
  let closed = 0
  let evals = 0
  const page: CdpPage = {
    async load(url) { loaded.push(url) },
    async evaluate<T>() {
      const got = (opts.scan ?? (() => ({ ready: true, links: [] })))(evals++)
      if (got instanceof Error) throw got
      return got as T
    },
    close() { closed += 1 }
  }
  const deps: CdpCoreDeps = {
    modules: [fakeModule],
    enabled: () => opts.enabled ?? true,
    limiter: new CdpRateLimiter({ perMinute: opts.perMinute ?? 10, backoffBaseMs: 60_000, backoffMaxMs: 600_000 }, () => t),
    openPage: async () => { if (opts.openFails) throw new Error('partition gone'); return page },
    download: async (_a, url) => {
      const got = (opts.download ?? (() => new Uint8Array([1, 2, 3])))(url)
      if (got instanceof Error) throw got
      return { bytes: got, mimeType: 'text/html' }
    },
    save: async (name) => `cdpfile://0123456789abcdef-${name}`,
    log: (l) => logs.push(l),
    sleep: async (ms) => { t += ms },
    now: () => t
  }
  const fetcher = createCdpFetcher(deps, { readyTimeoutMs: 3_000, pollMs: 1_000, maxFiles: 2, maxBytes: 1024, maxQueue: 2 })
  return { fetcher, logs, loaded, get closed() { return closed }, advance: (ms: number) => { t += ms } }
}

describe('createCdpFetcher (GX-021 网页补充取数主流程)', () => {
  it('selectors that never match fail silently, log, close the page, and back off', async () => {
    const h = harness({ scan: () => ({ ready: false, links: [] }) })
    const r = await h.fetcher.fetchFiles(req())
    expect(r).toEqual({ status: 'failed', media: [] })
    expect(h.logs.some((l) => l.includes('selectors not ready') && l.includes('fake/1'))).toBe(true)
    expect(h.closed).toBe(1)
    // backoff: the next message on this account is skipped without opening a page
    const next = await h.fetcher.fetchFiles(req())
    expect(next.status).toBe('backoff')
    expect(h.loaded).toHaveLength(1)
  })

  it('a page script that throws every time is a silent failure too', async () => {
    const h = harness({ scan: () => new Error('Script failed to execute') })
    await expect(h.fetcher.fetchFiles(req())).resolves.toEqual({ status: 'failed', media: [] })
    expect(h.closed).toBe(1)
  })

  it('a page that throws once while loading and then shows the reply still works', async () => {
    const h = harness({
      scan: (n) => n === 0 ? new Error('navigating') : {
        ready: true, links: [{ href: 'https://files.fake.test/a', download: 'landing.html', kind: 'file' }]
      }
    })
    const r = await h.fetcher.fetchFiles(req())
    expect(r.status).toBe('ok')
    expect(r.media).toEqual([{ kind: 'file', path: 'cdpfile://0123456789abcdef-landing.html', name: 'landing.html', mimeType: 'text/html' }])
  })

  it('opening the page failing never throws', async () => {
    const h = harness({ openFails: true })
    await expect(h.fetcher.fetchFiles(req())).resolves.toMatchObject({ status: 'failed' })
    expect(h.logs.some((l) => l.includes('partition gone') && l.includes('backoff'))).toBe(true)
  })

  it('file links off the allowlist are dropped; none left = empty (no backoff)', async () => {
    const h = harness({
      scan: () => ({ ready: true, links: [
        { href: 'https://evil.example/x', download: 'x.html', kind: 'file' },
        { href: 'http://files.fake.test/plain', download: 'p.html', kind: 'file' }
      ] })
    })
    expect((await h.fetcher.fetchFiles(req())).status).toBe('empty')
    expect((await h.fetcher.fetchFiles(req())).status).toBe('empty')
  })

  it('a page url off the allowlist is never opened', async () => {
    const h = harness()
    const mod = { ...fakeModule, pageUrl: () => 'https://elsewhere.test/c/1' }
    const f = createCdpFetcher({
      modules: [mod], enabled: () => true, limiter: new CdpRateLimiter(), openPage: async () => { throw new Error('must not open') },
      download: async () => ({ bytes: new Uint8Array(), mimeType: '' }), save: async () => '', log: (l) => h.logs.push(l),
      sleep: async () => undefined, now: () => 0
    })
    expect((await f.fetchFiles(req())).status).toBe('failed')
    expect(h.logs.some((l) => l.includes('no allowed page url'))).toBe(true)
  })

  it('caps the number of files and keeps the ones that downloaded', async () => {
    const h = harness({
      scan: () => ({ ready: true, links: ['a', 'b', 'c'].map((n) => ({ href: `https://files.fake.test/${n}`, download: `${n}.html`, kind: 'file' as const })) }),
      download: (url) => url.endsWith('/a') ? new Error('HTTP 403') : new Uint8Array([1])
    })
    const r = await h.fetcher.fetchFiles(req())
    expect(r.status).toBe('ok')
    expect(r.media.map((m) => m.name)).toEqual(['b.html'])
    expect(h.logs.some((l) => l.includes('download fail host=files.fake.test') && !l.includes('?'))).toBe(true)
  })

  it('does nothing when disabled, unsupported, already has files, or the text does not call for one', async () => {
    expect((await harness({ enabled: false }).fetcher.fetchFiles(req())).status).toBe('disabled')
    const h = harness()
    expect((await h.fetcher.fetchFiles(req({ platform: 'hermes' }))).status).toBe('unsupported')
    expect((await h.fetcher.fetchFiles(req({ mediaCount: 1 }))).status).toBe('not-needed')
    expect((await h.fetcher.fetchFiles(req({ text: '好的' }))).status).toBe('not-needed')
    expect(h.loaded).toHaveLength(0)
  })

  it('the same message is fetched once', async () => {
    const h = harness()
    const one = req({ messageId: 'same' })
    expect((await h.fetcher.fetchFiles(one)).status).toBe('empty')
    expect((await h.fetcher.fetchFiles(one)).status).toBe('duplicate')
  })

  it('rate limit per account per minute', async () => {
    const h = harness({ perMinute: 1 })
    expect((await h.fetcher.fetchFiles(req())).status).toBe('empty')
    expect((await h.fetcher.fetchFiles(req())).status).toBe('rate-limited')
    expect((await h.fetcher.fetchFiles(req({ accountId: 'other' }))).status).toBe('empty')
    h.advance(61_000)
    expect((await h.fetcher.fetchFiles(req())).status).toBe('empty')
  })

  it('a malformed request never throws', async () => {
    const h = harness()
    await expect(h.fetcher.fetchFiles(undefined as unknown as CdpFetchRequest)).resolves.toMatchObject({ status: expect.any(String) })
  })
})
