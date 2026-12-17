import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizeLocalPort, normalizeNgrokDomain, normalizePublicBaseUrl } from '@shared/publicAddress'

const mocks = vi.hoisted(() => ({ userDataDir: '' }))
vi.mock('electron', () => ({ app: { getPath: () => mocks.userDataDir }, safeStorage: {} }))

import { answerProbe, probeBody, probePublicBase, startProbeServer, type FetchLike } from './probe'
import {
  ensurePathKey,
  loadPublicAddress,
  publicAddressView,
  readNgrokAuthtoken,
  resetPublicAddressForTests,
  rotatePathKey,
  sanitizeStoredPublicAddress,
  setNgrokAuthtoken,
  setPublicAddress,
  setPublicAddressSecretBoxForTests
} from './store'
import { ngrokErrorHint, parseNgrokLogLine, splitCommandLine, startCustomTunnel } from './tunnels'

/** 假钥匙串：可逆「加密」，便于断言明文没落盘。 */
const fakeBox = {
  available: async () => true,
  encrypt: async (s: string) => `enc:${Buffer.from(s).toString('hex')}`,
  decrypt: async (e: string) => (e.startsWith('enc:') ? Buffer.from(e.slice(4), 'hex').toString() : null)
}

describe('shared normalizers', () => {
  it('normalizes public base URLs', () => {
    expect(normalizePublicBaseUrl(' https://mcp.example.com/ ')).toBe('https://mcp.example.com')
    expect(normalizePublicBaseUrl('https://example.com/botark//')).toBe('https://example.com/botark')
    expect(normalizePublicBaseUrl('http://1.2.3.4:8080')).toBe('http://1.2.3.4:8080')
    expect(normalizePublicBaseUrl('ftp://example.com')).toBeUndefined()
    expect(normalizePublicBaseUrl('https://example.com/?a=1')).toBeUndefined()
    expect(normalizePublicBaseUrl('https://u:p@example.com')).toBeUndefined()
    expect(normalizePublicBaseUrl('not a url')).toBeUndefined()
  })

  it('normalizes ngrok domains and ports', () => {
    expect(normalizeNgrokDomain('https://Abc-123.ngrok-free.dev/')).toBe('abc-123.ngrok-free.dev')
    expect(normalizeNgrokDomain('abc')).toBeUndefined()
    expect(normalizeNgrokDomain('bad_host.dev')).toBeUndefined()
    expect(normalizeLocalPort(18080)).toBe(18080)
    expect(normalizeLocalPort('18080')).toBe(18080)
    expect(normalizeLocalPort(80)).toBeUndefined()
    expect(normalizeLocalPort(70000)).toBeUndefined()
    expect(normalizeLocalPort(1.5)).toBeUndefined()
  })
})

describe('public address store', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'botark-public-address-'))
    mocks.userDataDir = dir
    resetPublicAddressForTests()
  })
  afterEach(async () => {
    resetPublicAddressForTests()
    await rm(dir, { recursive: true, force: true })
  })

  it('drops junk when sanitizing', () => {
    const clean = sanitizeStoredPublicAddress({
      mode: 'weird',
      customBaseUrl: 'javascript:alert(1)',
      customCommand: 'frpc\nrm -rf /',
      localPort: 22,
      pathKeysEnc: { dispatch: 'enc:aa', 'Bad Name': 'x', other: 5 }
    })
    expect(clean).toEqual({ mode: 'temporary', pathKeysEnc: { dispatch: 'enc:aa' } })
  })

  it('validates mode changes and keeps secrets', async () => {
    setPublicAddressSecretBoxForTests(fakeBox)
    await setNgrokAuthtoken('tok_ABC-123')
    expect(() => setPublicAddress({ mode: 'custom' })).toThrow('公网基地址')
    expect(() => setPublicAddress({ mode: 'ngrok', ngrokDomain: 'nope' })).toThrow('ngrok 域名')
    expect(() => setPublicAddress({ mode: 'custom', customBaseUrl: 'https://a.com', localPort: 99 })).toThrow('端口')
    expect(() => setPublicAddress({ mode: 'custom', customBaseUrl: 'https://a.com', customCommand: 'a\nb' })).toThrow('一行')
    setPublicAddress({ mode: 'ngrok', ngrokDomain: 'abc.ngrok-free.dev' })
    expect(await readNgrokAuthtoken()).toBe('tok_ABC-123')
    const view = await publicAddressView()
    expect(view).toMatchObject({ mode: 'ngrok', ngrokTokenSet: true, ngrokDomain: 'abc.ngrok-free.dev', secretsPersisted: true })
    const disk = await readFile(join(dir, 'botark-public-address.json'), 'utf8')
    expect(disk).not.toContain('tok_ABC-123')
    await setNgrokAuthtoken(null)
    expect(await readNgrokAuthtoken()).toBeUndefined()
    expect(loadPublicAddress().mode).toBe('ngrok')
  })

  it('persists path keys encrypted and survives a reload', async () => {
    setPublicAddressSecretBoxForTests(fakeBox)
    const first = await ensurePathKey('dispatch')
    expect(first.persisted).toBe(true)
    expect(first.key).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const disk = await readFile(join(dir, 'botark-public-address.json'), 'utf8')
    expect(disk).not.toContain(first.key)

    resetPublicAddressForTests()
    setPublicAddressSecretBoxForTests(fakeBox)
    expect((await ensurePathKey('dispatch')).key).toBe(first.key)
    const rotated = await rotatePathKey('dispatch')
    expect(rotated.key).not.toBe(first.key)
    expect((await ensurePathKey('dispatch')).key).toBe(rotated.key)
  })

  it('falls back to memory-only keys when the keychain is unavailable', async () => {
    setPublicAddressSecretBoxForTests({ ...fakeBox, available: async () => false })
    const a = await ensurePathKey('dispatch')
    expect(a.persisted).toBe(false)
    expect((await ensurePathKey('dispatch')).key).toBe(a.key)
    await setNgrokAuthtoken('tok1')
    expect(await readNgrokAuthtoken()).toBe('tok1')
    const disk = await readFile(join(dir, 'botark-public-address.json'), 'utf8').catch(() => '')
    expect(disk).not.toContain('tok1')
    expect((await publicAddressView()).secretsPersisted).toBe(false)
  })
})

describe('ngrok log parsing', () => {
  it('finds the tunnel URL and maps errors', () => {
    expect(parseNgrokLogLine('{"lvl":"info","msg":"started tunnel","obj":"tunnels","name":"command_line","addr":"http://127.0.0.1:5000","url":"https://abc-1.ngrok-free.dev"}')).toEqual({ url: 'https://abc-1.ngrok-free.dev' })
    expect(parseNgrokLogLine('{"lvl":"info","msg":"client session established"}')).toBeNull()
    expect(parseNgrokLogLine('not json')).toBeNull()
    const err = parseNgrokLogLine('{"lvl":"eror","msg":"failed to reconnect session","err":"authentication failed: The authtoken you specified is invalid. ERR_NGROK_107"}')
    expect(err).toEqual({ error: expect.stringContaining('authtoken') })
    expect(ngrokErrorHint('ERR_NGROK_108 limited to 1 simultaneous session')).toContain('别处在线')
    expect(ngrokErrorHint('something odd')).toContain('something odd')
  })

  it('splits command lines without a shell', () => {
    expect(splitCommandLine('frpc -c "C:/my dir/frpc.toml"')).toEqual(['frpc', '-c', 'C:/my dir/frpc.toml'])
    expect(splitCommandLine("cloudflared tunnel run 'my tunnel'")).toEqual(['cloudflared', 'tunnel', 'run', 'my tunnel'])
    expect(splitCommandLine('  a   b ')).toEqual(['a', 'b'])
    expect(splitCommandLine('a ""')).toEqual(['a', ''])
    expect(() => splitCommandLine('a "b')).toThrow('引号')
  })

  it('custom mode without a command just returns the base', async () => {
    const handle = await startCustomTunnel({ baseUrl: 'https://mcp.example.com/' })
    expect(handle.publicBase).toBe('https://mcp.example.com')
    handle.stop()
  })

  it('custom mode reports a command that exits immediately', async () => {
    await expect(startCustomTunnel({ baseUrl: 'https://x.com', command: `${process.execPath} -e "process.exit(3)"` })).rejects.toThrow('退出码 3')
  })
})

describe('connectivity probe', () => {
  it('answers only the current nonce', () => {
    const res = { writeHead: vi.fn(), end: vi.fn() }
    const req = (url: string, method = 'GET') => ({ url, method }) as never
    expect(answerProbe(req('/.well-known/botark-probe/abc'), res as never, 'abc')).toBe(true)
    expect(answerProbe(req('/.well-known/botark-probe/zzz'), res as never, 'abc')).toBe(false)
    expect(answerProbe(req('/.well-known/botark-probe/abc', 'POST'), res as never, 'abc')).toBe(false)
    expect(answerProbe(req('/.well-known/botark-probe/abc'), res as never, undefined)).toBe(false)
  })

  it('round-trips through a real local probe server', async () => {
    const probe = await startProbeServer()
    try {
      const result = await probePublicBase(probe.localUrl, probe.nonce, { attempts: 1 })
      expect(result.ok).toBe(true)
      const wrong = await probePublicBase(probe.localUrl, 'other', { attempts: 1 })
      expect(wrong.ok).toBe(false)
      expect(wrong.error).toContain('404')
    } finally {
      await probe.close()
    }
  })

  it('explains a base that answers with someone else’s content', async () => {
    const fetchImpl: FetchLike = async () => ({ status: 200, text: async () => 'hello' })
    const result = await probePublicBase('https://x.com', 'n', { fetchImpl, attempts: 1 })
    expect(result).toEqual({ ok: false, error: expect.stringContaining('不是这台电脑') })
    const okFetch: FetchLike = async (_url, init) => {
      expect(init.headers['ngrok-skip-browser-warning']).toBe('1')
      return { status: 200, text: async () => probeBody('n') }
    }
    expect((await probePublicBase('https://x.com/', 'n', { fetchImpl: okFetch, attempts: 1 })).ok).toBe(true)
  })
})
