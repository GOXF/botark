import { afterEach, describe, expect, it, vi } from 'vitest'
import { MCP_QUIET_MS, applyMcpPatch, phoneMayApply } from '@shared/mobileSyncMcp'
import { McpControl, type McpPersisted } from './mcpControl'

// GOXF #96: permission rules (phone can't raise), first-come confirmations, timeout, 30-min quiet, token rotation.

const memStore = () => {
  let saved: McpPersisted | null = null
  return {
    get saved() { return saved },
    read: () => saved,
    write: (d: McpPersisted) => { saved = JSON.parse(JSON.stringify(d)) },
    seal: (t: string) => `sealed:${Buffer.from(t).toString('base64')}`,
    open: (s: string) => Buffer.from(s.slice(7), 'base64').toString()
  }
}

const sendOn = (c: McpControl, askEach = true) => c.update({ enabled: true, access: 'send', askEach }, 'desktop')
const ask = { client: 'Claude', kind: 'send' as const, botId: 'b1', botName: 'Gemini 研究员', sessionId: 's1', text: '你好' }

afterEach(() => vi.useRealTimers())

describe('#96 permission rules', () => {
  it('defaults to off / read-only, and read → send turns 每条先问我 on', () => {
    const c = new McpControl()
    expect(c.getSettings()).toEqual({ enabled: false, access: 'read', askEach: true })
    expect(applyMcpPatch({ enabled: true, access: 'read', askEach: false }, { access: 'send' }).askEach).toBe(true)
  })

  it('a phone can turn off and lower, but never turn on, raise or drop 每条先问我', () => {
    const c = new McpControl()
    expect(c.update({ enabled: true }, 'phone')).toMatchObject({ ok: false, message: '开启 MCP 要在电脑上做' })
    c.update({ enabled: true }, 'desktop')
    expect(c.update({ access: 'send' }, 'phone')).toMatchObject({ ok: false })
    sendOn(c)
    expect(c.update({ askEach: false }, 'phone')).toMatchObject({ ok: false, message: '关闭「每条先问我」要在电脑上做' })
    c.update({ askEach: false }, 'desktop')
    expect(c.update({ askEach: true }, 'phone').ok).toBe(true)
    expect(c.update({ access: 'read' }, 'phone').ok).toBe(true)
    expect(c.update({ enabled: false }, 'phone').ok).toBe(true)
    expect(c.getSettings()).toEqual({ enabled: false, access: 'read', askEach: true })
    expect(phoneMayApply({ enabled: true, access: 'send', askEach: true }, { enabled: true, access: 'send', askEach: true })).toBeNull()
  })
})

describe('#96 confirmations', () => {
  it('first answer wins; the second one gets the stored record and changes nothing', async () => {
    const c = new McpControl()
    sendOn(c)
    const pending = c.confirm(ask)
    const id = c.view().pending[0]!.id
    expect(c.view().pending[0]).toMatchObject({ client: 'Claude', botName: 'Gemini 研究员', text: '你好' })
    const first = c.decide(id, true, 'phone')
    const second = c.decide(id, false, 'desktop')
    expect(first).toMatchObject({ ok: true, already: false, record: { allow: true, by: 'phone' } })
    expect(second).toMatchObject({ ok: true, already: true, record: { allow: true, by: 'phone' } })
    await expect(pending).resolves.toEqual({ allow: true, approvedBy: 'phone' })
    expect(c.view().pending).toHaveLength(0)
  })

  it('denies by itself after the TTL', async () => {
    vi.useFakeTimers()
    const c = new McpControl({ confirmTtlMs: 120_000 })
    sendOn(c)
    const pending = c.confirm(ask)
    const id = c.view().pending[0]!.id
    vi.advanceTimersByTime(119_000)
    expect(c.view().pending).toHaveLength(1)
    vi.advanceTimersByTime(1_000)
    await expect(pending).resolves.toEqual({ allow: false, by: 'timeout' })
    expect(c.decide(id, true, 'phone')).toMatchObject({ already: true, record: { allow: false, by: 'timeout' } })
  })

  it('「这个会话 30 分钟内不再问」 skips asking for that AI + bot + session only, until it runs out', async () => {
    let now = 1_000_000
    const c = new McpControl({ now: () => now })
    sendOn(c)
    const first = c.confirm(ask)
    c.decide(c.view().pending[0]!.id, true, 'desktop', true)
    await expect(first).resolves.toEqual({ allow: true, approvedBy: 'desktop' })
    await expect(c.confirm(ask)).resolves.toEqual({ allow: true, approvedBy: 'auto' })
    void c.confirm({ ...ask, sessionId: 's2' })
    void c.confirm({ ...ask, client: 'Hark' })
    expect(c.view().pending).toHaveLength(2)
    now += MCP_QUIET_MS + 1
    void c.confirm(ask)
    expect(c.view().pending).toHaveLength(3)
  })

  it('no confirmation when 每条先问我 is off; lowering to read denies what is waiting', async () => {
    const c = new McpControl()
    sendOn(c, false)
    await expect(c.confirm(ask)).resolves.toEqual({ allow: true, approvedBy: 'auto' })
    c.update({ askEach: true }, 'phone')
    const waiting = c.confirm(ask)
    c.update({ access: 'read' }, 'phone')
    await expect(waiting).resolves.toMatchObject({ allow: false })
  })
})

describe('#96 token', () => {
  it('is stored sealed only, survives a restart, and rotating refuses the old one as stale', () => {
    const store = memStore()
    const c = new McpControl(store)
    const old = c.revealToken()
    expect(JSON.stringify(store.saved)).not.toContain(old)
    expect(new McpControl(store).revealToken()).toBe(old)
    c.touchClient('s1', 'Claude')
    c.rotateToken()
    expect(c.view().clients).toHaveLength(0)
    expect(c.authenticate(c.revealToken())).toBe('ok')
    expect(c.authenticate(old)).toBe('stale')
    expect(c.authenticate('guess')).toBe('bad')
    expect(c.view().staleToken).toMatchObject({ count: 1 })
    expect(c.view().log[0]).toMatchObject({ tag: '口令被拒' })
    expect(c.view().tokenTail).toBe(c.revealToken().slice(-4))
  })

  it('without a keychain the token is kept in memory only', () => {
    const store = memStore()
    const c = new McpControl({ read: store.read, write: store.write, open: store.open, seal: () => null })
    expect(c.view().tokenPersisted).toBe(false)
    expect(store.saved?.sealedToken).toBeUndefined()
  })
})
