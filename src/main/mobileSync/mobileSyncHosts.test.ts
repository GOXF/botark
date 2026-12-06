import type { NetworkInterfaceInfo } from 'node:os'
import { WebSocket } from 'ws'
import { describe, expect, it } from 'vitest'
import { parsePairingUri, type MobileHostEntry } from '@shared/mobileSync'
import { discoverReachableHostEntries, sameHostSet, scoreHost } from './mobileSyncHosts'
import { MobileSyncServer } from './mobileSyncServer'

function v4(address: string, internal = false): NetworkInterfaceInfo {
  return { address, family: 'IPv4', internal, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: null }
}

async function until(check: () => boolean, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!check()) {
    if (Date.now() > deadline) throw new Error('condition not met in time')
    await new Promise((r) => setTimeout(r, 5))
  }
}

describe('mobileSyncHosts address kinds', () => {
  it('tags Wi-Fi/LAN, Tailscale and other addresses by score', () => {
    expect(scoreHost('Wi-Fi', '203.0.113.5')).toEqual({ score: 10, kind: 'wifi' })
    expect(scoreHost('eth0', '192.168.1.20').kind).toBe('wifi')
    expect(scoreHost('eth0', '10.0.0.8').kind).toBe('wifi')
    expect(scoreHost('eth0', '172.20.1.2').kind).toBe('wifi')
    expect(scoreHost('Tailscale', '100.101.102.103')).toEqual({ score: 35, kind: 'tailscale' })
    expect(scoreHost('eth1', '100.128.0.1').kind).toBe('other') // outside 100.64.0.0/10
    expect(scoreHost('eth1', '203.0.113.9').kind).toBe('other')
  })

  it('orders entries Wi-Fi first, skips loopback/link-local/IPv6, falls back to 127.0.0.1', () => {
    const entries = discoverReachableHostEntries({
      Tailscale: [v4('100.80.1.2')],
      'Wi-Fi': [v4('192.168.1.20')],
      lo: [v4('127.0.0.1', true)],
      eth9: [v4('169.254.3.4'), { ...v4('fe80::1'), family: 'IPv6', scopeid: 1 }],
      vpn: [v4('203.0.113.9')]
    })
    expect(entries).toEqual([
      { host: '192.168.1.20', kind: 'wifi' },
      { host: '100.80.1.2', kind: 'tailscale' },
      { host: '203.0.113.9', kind: 'other' }
    ])
    expect(discoverReachableHostEntries({})).toEqual([{ host: '127.0.0.1', kind: 'other' }])
  })

  it('compares host sets ignoring order', () => {
    const a: MobileHostEntry[] = [{ host: '192.168.1.20', kind: 'wifi' }, { host: '100.80.1.2', kind: 'tailscale' }]
    expect(sameHostSet(a, [...a].reverse())).toBe(true)
    expect(sameHostSet(a, a.slice(0, 1))).toBe(false)
    expect(sameHostSet(a, [a[0]!, { host: '100.80.1.3', kind: 'tailscale' }])).toBe(false)
  })
})

describe('MobileSyncServer hosts updates', () => {
  it('reports kinds in state and pushes a hosts event to paired phones when Tailscale comes up', async () => {
    let current: MobileHostEntry[] = [{ host: '192.168.1.20', kind: 'wifi' }]
    const server = new MobileSyncServer({ defaultPort: 0, discoverHosts: () => current, hostRescanIntervalMs: 60_000 })
    let ws: WebSocket | undefined
    try {
      const started = await server.start()
      expect(started.hostEntries).toEqual(current)
      expect(started.hosts).toEqual(['192.168.1.20'])
      const base = `http://127.0.0.1:${started.port}`
      const pair = await fetch(`${base}/api/mobile/v1/pair`, {
        method: 'POST', body: JSON.stringify({ pairToken: parsePairingUri(started.pairUri!)?.token })
      })
      const { deviceToken } = await pair.json() as { deviceToken: string }

      ws = new WebSocket(`${base.replace('http:', 'ws:')}/api/mobile/v1/ws?token=${deviceToken}`)
      const frames: Array<Record<string, unknown>> = []
      ws.on('message', (data) => frames.push(JSON.parse(String(data)) as Record<string, unknown>))
      await until(() => frames.length >= 2)
      expect(frames.map((f) => f['type'])).toEqual(['snapshot', 'hosts'])

      expect(server.rescanHosts()).toBe(false) // unchanged → nothing pushed

      current = [{ host: '192.168.1.20', kind: 'wifi' }, { host: '100.80.1.2', kind: 'tailscale' }]
      expect(server.rescanHosts()).toBe(true)
      await until(() => frames.length >= 3)
      expect(frames[2]).toEqual({
        type: 'hosts',
        hosts: ['192.168.1.20', '100.80.1.2'],
        entries: current,
        port: started.port
      })
      const state = server.getState()
      expect(state.hostEntries).toEqual(current)
      expect(parsePairingUri(state.pairUri!)?.hosts).toEqual(['192.168.1.20', '100.80.1.2'])
      expect(frames).toHaveLength(3)
    } finally {
      ws?.terminate()
      await server.stop()
    }
  })

  it('re-scans on its timer while running and stops after stop()', async () => {
    let current: MobileHostEntry[] = [{ host: '192.168.1.20', kind: 'wifi' }]
    let calls = 0
    const server = new MobileSyncServer({
      defaultPort: 0,
      hostRescanIntervalMs: 20,
      discoverHosts: () => { calls += 1; return current }
    })
    try {
      await server.start()
      current = [{ host: '100.80.1.2', kind: 'tailscale' }]
      await new Promise((r) => setTimeout(r, 80))
      expect(server.getState().hostEntries).toEqual(current)
    } finally {
      await server.stop()
    }
    const after = calls
    await new Promise((r) => setTimeout(r, 60))
    expect(calls).toBe(after)
  })
})
