import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeAllLocalProxyBridges } from '../localProxyBridge'

/** GOXF: 软件默认代理 — accounts on 跟随系统 resolve through it. */
const dir = mkdtempSync(join(tmpdir(), 'botark-default-proxy-'))
const applied = new Map<string, unknown>()

vi.mock('electron', () => ({
  app: { getPath: () => dir },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (plain: string) => Buffer.from(`ok:${plain}`, 'utf8'),
    decryptStringAsync: async (buf: Buffer) => ({ result: buf.toString('utf8').slice(3), shouldReEncrypt: false })
  },
  session: {
    fromPartition: (partition: string) => ({
      setProxy: async (cfg: unknown) => void applied.set(partition, cfg),
      closeAllConnections: async () => undefined
    })
  }
}))
vi.mock('../webContentsViewManager', () => ({ partitionForAccount: (id: string) => `persist:test-${id}` }))

const proxy = await import('./accountProxy')
const store = await import('../goxfDefaultProxyStore')
const { DIRECT_PROXY_URL } = await import('../proxyTransport')

const part = (id: string) => applied.get(`persist:test-${id}`)
const readJson = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'))

afterAll(async () => {
  await closeAllLocalProxyBridges()
  rmSync(dir, { recursive: true, force: true })
})

beforeEach(() => {
  applied.clear()
  writeFileSync(join(dir, 'muse-account-proxy.json'), '{}')
  writeFileSync(join(dir, 'muse-proxy-pool.json'), '[]')
  writeFileSync(join(dir, 'goxf-default-proxy.json'), JSON.stringify({ choice: 'system' }))
  store.resetDefaultProxyCacheForTests()
})

async function poolOf(lines: string) {
  await proxy.importProxyPool(lines)
  return proxy.listProxyPool()
}

describe('GOXF 软件默认代理', () => {
  it('跟随系统 (default) keeps the OS proxy, as before', async () => {
    await proxy.applyProxyToPartition('a1')
    expect(part('a1')).toEqual({ mode: 'system' })
    await expect(proxy.loadAccountProxyUrl('a1')).resolves.toBeUndefined()
  })

  it('直连: accounts without a proxy of their own go direct, in Chromium and in Node', async () => {
    store.writeDefaultProxy({ choice: 'direct' })
    await proxy.applyProxyToPartition('a1')
    expect(part('a1')).toEqual({ mode: 'direct' })
    await expect(proxy.loadAccountTransportProxyUrl('a1')).resolves.toBe(DIRECT_PROXY_URL)
  })

  it('池中代理: 跟随系统 accounts use that entry; an account with its own proxy keeps it', async () => {
    const [p1] = await poolOf('socks5://9.9.9.9:1080\nhttp://8.8.8.8:3128')
    store.writeDefaultProxy({ choice: 'pool', poolId: p1!.id })
    await proxy.setAccountProxy('own', { mode: 'http', host: '7.7.7.7', port: 8080 })

    await proxy.applyProxyToPartition('a1')
    expect(part('a1')).toMatchObject({ mode: 'fixed_servers', proxyRules: 'socks5://9.9.9.9:1080' })
    await expect(proxy.loadAccountProxyUrl('a1')).resolves.toBe('socks5://9.9.9.9:1080')
    await expect(proxy.loadAccountProxyUrl('own')).resolves.toBe('http://7.7.7.7:8080')
    // The default does not count as an assignment.
    expect((await proxy.listProxyPool())[0]!.assignedAccountIds).toEqual([])
    // Remembered so startup can fail closed on it.
    expect(readJson('goxf-default-proxy.json').knownAccountIds).toContain('a1')
  })

  it('removing the default entry puts it back to 跟随系统 and re-applies those accounts', async () => {
    const [p1] = await poolOf('socks5://9.9.9.9:1080')
    store.writeDefaultProxy({ choice: 'pool', poolId: p1!.id })
    await proxy.applyProxyToPartition('a1')
    const reverted: string[] = []
    await proxy.removeProxyPoolItem(p1!.id, async (id) => void reverted.push(id))
    expect(store.readDefaultProxy()).toEqual({ choice: 'system' })
    expect(reverted).toContain('a1')
    expect(part('a1')).toEqual({ mode: 'system' })
  })

  it('a default entry that cannot be read blocks the partition instead of going direct', async () => {
    store.writeDefaultProxy({ choice: 'pool', poolId: 'gone' })
    await expect(proxy.applyProxyToPartition('a1')).rejects.toThrow('软件默认代理不可用')
    expect(part('a1')).toMatchObject({ proxyRules: 'http://127.0.0.1:9' })
  })

  it('startup fails closed on known default accounts, then applies the default', async () => {
    const [p1] = await poolOf('socks5://9.9.9.9:1080')
    store.writeDefaultProxy({ choice: 'pool', poolId: p1!.id })
    store.rememberDefaultAccounts(['a2'])
    await proxy.applyAllStoredProxies(() => undefined)
    expect(part('a2')).toMatchObject({ proxyRules: 'socks5://9.9.9.9:1080' })
  })

  it('the updater and subscription downloads try the default entry first', async () => {
    const [p1, p2] = await poolOf('socks5://9.9.9.9:1080\nsocks5://6.6.6.6:1080')
    store.writeDefaultProxy({ choice: 'pool', poolId: p2!.id })
    await expect(proxy.updaterPoolProxy()).resolves.toMatchObject({ rules: 'socks5://6.6.6.6:1080' })
    expect(p1).toBeDefined()
  })

  it('rejects malformed settings', () => {
    expect(() => store.parseDefaultProxy({ choice: 'pool' })).toThrow()
    expect(() => store.parseDefaultProxy({ choice: 'nope' })).toThrow()
    expect(store.parseDefaultProxy({ choice: 'direct', poolId: 'x' })).toEqual({ choice: 'direct' })
  })
})
