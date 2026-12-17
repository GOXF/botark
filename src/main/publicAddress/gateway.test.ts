import { describe, expect, it, vi } from 'vitest'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { matchMount, normalizePrefix, PublicGateway } from './gateway'
import { PROBE_PREFIX, probeBody } from './probe'
import { handleControlRequest } from '../mobileSync/mcp/mcpPublish'
import { hashDispatchToken } from '../mcp/dispatchServer'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/botark-test' }, safeStorage: { isEncryptionAvailable: () => false } }))

const echo = (tag: string) => (req: IncomingMessage, res: ServerResponse) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end(`${tag}:${req.url}`)
}

describe('gateway prefix matching', () => {
  it('normalizes prefixes and rejects unsafe ones', () => {
    expect(normalizePrefix('mcp/')).toBe('/mcp')
    expect(() => normalizePrefix('/')).toThrow()
    expect(() => normalizePrefix('/a/../b')).toThrow()
    expect(() => normalizePrefix('/a//b')).toThrow()
  })

  it('picks the longest prefix and keeps the query', () => {
    const mounts = [{ prefix: '/portal' }, { prefix: '/portal/abc' }, { prefix: '/mcp' }]
    expect(matchMount(mounts, '/portal/abc/raw?path=a')).toEqual({ mount: { prefix: '/portal/abc' }, rest: '/raw?path=a' })
    expect(matchMount(mounts, '/mcp')?.rest).toBe('/')
    expect(matchMount(mounts, '/mcpx')).toBeNull()
    expect(matchMount(mounts, '/')).toBeNull()
  })
})

describe('PublicGateway', () => {
  it('routes mounts on one listener, 404s the rest, and stops when the last unmounts', async () => {
    const onChange = vi.fn()
    const gw = new PublicGateway({ startTunnel: async () => null, onChange })
    const a = await gw.mount({ prefix: '/mcp', handler: echo('mcp') })
    const b = await gw.mount({ prefix: '/portal/xyz', strip: true, handler: echo('portal') })
    expect(a.publicBase).toBe(b.publicBase)
    expect(b.url).toBe(`${a.publicBase}/portal/xyz`)

    expect(await (await fetch(`${a.publicBase}/mcp/key123`)).text()).toBe('mcp:/mcp/key123')
    expect(await (await fetch(`${b.url}/raw?path=x`)).text()).toBe('portal:/raw?path=x')
    expect((await fetch(`${a.publicBase}/control`)).status).toBe(404)
    expect((await fetch(`${a.publicBase}/`)).status).toBe(404)

    await a.unmount()
    expect(gw.isRunning).toBe(true)
    expect((await fetch(`${b.publicBase}/mcp`)).status).toBe(404)
    await b.unmount()
    expect(gw.isRunning).toBe(false)
    expect(onChange).toHaveBeenCalled()
  })

  it('answers the one-time probe at the gateway level', async () => {
    const gw = new PublicGateway({ startTunnel: async () => null })
    const m = await gw.mount({ prefix: '/mcp', handler: echo('mcp') })
    gw.probeNonce = 'abc123'
    const res = await fetch(`${m.publicBase}${PROBE_PREFIX}abc123`)
    expect(await res.text()).toBe(probeBody('abc123'))
    gw.probeNonce = undefined
    expect((await fetch(`${m.publicBase}${PROBE_PREFIX}abc123`)).status).toBe(404)
    await m.unmount()
  })

  it('stop() tells every mount and frees the tunnel', async () => {
    const stopTunnel = vi.fn()
    const gw = new PublicGateway({
      startTunnel: async () => ({ mode: 'ngrok', publicBase: 'https://x.ngrok-free.dev', stop: stopTunnel, onExit: () => {} })
    })
    const closed = vi.fn()
    const m = await gw.mount({ prefix: '/mcp', handler: echo('mcp'), onClosed: closed })
    expect(m.url).toBe('https://x.ngrok-free.dev/mcp')
    expect(m.mode).toBe('ngrok')
    await gw.stop()
    expect(stopTunnel).toHaveBeenCalledOnce()
    expect(closed).toHaveBeenCalledOnce()
    expect(gw.isRunning).toBe(false)
    expect(gw.prefixes).toEqual([])
  })

  it('does not keep a mount when the tunnel fails to start', async () => {
    const gw = new PublicGateway({ startTunnel: async () => { throw new Error('no ngrok') } })
    await expect(gw.mount({ prefix: '/mcp', handler: echo('mcp') })).rejects.toThrow('no ngrok')
    expect(gw.prefixes).toEqual([])
    expect(gw.isRunning).toBe(false)
  })

  it('rejects mounting the same prefix twice', async () => {
    const gw = new PublicGateway({ startTunnel: async () => null })
    const m = await gw.mount({ prefix: '/mcp', handler: echo('mcp') })
    await expect(gw.mount({ prefix: '/mcp', handler: echo('again') })).rejects.toThrow()
    await m.unmount()
  })
})

describe('MCP control behind the gateway', () => {
  function fakeRes() {
    const out: { status?: number; body?: string } = {}
    const res = {
      writeHead(status: number) {
        out.status = status
        return res
      },
      end(body?: string) {
        out.body = body
        return res
      }
    }
    return { res: res as unknown as ServerResponse, out }
  }

  const key = 'k'.repeat(43)
  const hub = {
    control: { revealToken: () => 'control-token' },
    handleMcp: vi.fn(async (req: IncomingMessage, res: ServerResponse) => {
      res.writeHead(200).end(String(req.headers.authorization ?? ''))
    })
  } as unknown as Parameters<typeof handleControlRequest>[0]

  it('fills in the control token only for the right path key', async () => {
    const ok = fakeRes()
    await handleControlRequest(hub, hashDispatchToken(key), { url: `/${key}`, headers: {} } as IncomingMessage, ok.res)
    expect(ok.out).toEqual({ status: 200, body: 'Bearer control-token' })

    const bad = fakeRes()
    await handleControlRequest(hub, hashDispatchToken(key), { url: `/${'x'.repeat(43)}`, headers: {} } as IncomingMessage, bad.res)
    expect(bad.out.status).toBe(404)
  })

  it('passes /control through with whatever Bearer the client sent', async () => {
    const r = fakeRes()
    await handleControlRequest(hub, hashDispatchToken(key), { url: '/', headers: { authorization: 'Bearer mine' } } as IncomingMessage, r.res)
    expect(r.out.body).toBe('Bearer mine')
  })

  it('refuses browser origins', async () => {
    const r = fakeRes()
    await handleControlRequest(hub, hashDispatchToken(key), { url: `/${key}`, headers: { origin: 'https://evil.example' } } as IncomingMessage, r.res)
    expect(r.out.status).toBe(403)
  })
})
