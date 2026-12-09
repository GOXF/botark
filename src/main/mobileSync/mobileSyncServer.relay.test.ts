import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { describe, expect, it, vi } from 'vitest'
import { parsePairingUri, type MobileSendResult } from '@shared/mobileSync'
import { MobileSyncServer } from './mobileSyncServer'
import { RELAY_URL, relayHostEntries } from './mobileSyncRelayConfig'

/**
 * #95 方案 B: through the relay every request reaches the desktop from 127.0.0.1 (frpc's local
 * leg) with proxy headers. None of that may stand in for the paired-device token.
 */
const RELAY_HEADERS = { 'X-Forwarded-For': '203.0.113.9', 'X-Forwarded-Proto': 'https', Host: 'botark-m.haisiku.com' }

async function withServer(run: (base: string, srv: MobileSyncServer) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'botark-msync-relay-'))
  const onCommand = vi.fn()
  const onSendMessage = vi.fn(async (): Promise<MobileSendResult> => ({ ok: true, messageId: 'm1' }))
  const srv = new MobileSyncServer({
    storePath: join(dir, 'devices.json'),
    defaultPort: 0,
    hostName: 'Relay-Test',
    onCommand,
    onSendMessage,
    discoverHosts: () => [{ host: '192.168.1.20', kind: 'wifi' }, ...relayHostEntries(true)],
    getRelay: () => ({ state: 'connected', url: RELAY_URL, hasToken: true })
  })
  try {
    const state = await srv.start()
    await run(`http://127.0.0.1:${state.port}`, srv)
    expect(onCommand).not.toHaveBeenCalled()
    expect(onSendMessage).not.toHaveBeenCalled()
  } finally {
    await srv.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

async function wsStatus(url: string, headers: Record<string, string> = {}): Promise<number> {
  const ws = new WebSocket(url, { headers })
  const [, res] = (await Promise.race([
    once(ws, 'unexpected-response'),
    once(ws, 'open').then(() => [null, { statusCode: 101 }])
  ])) as [unknown, { statusCode?: number }]
  ws.terminate()
  return res.statusCode ?? 0
}

describe('mobile sync over the relay', () => {
  it('advertises the relay address in the pairing QR (after LAN) and reports relay status', async () => {
    await withServer(async (_base, srv) => {
      const state = srv.getState()
      expect(state.relay).toEqual({ state: 'connected', url: RELAY_URL, hasToken: true })
      expect(state.hostEntries.map((e) => e.kind)).toEqual(['wifi', 'relay'])
      expect(parsePairingUri(state.pairUri ?? '')?.hosts).toEqual(['192.168.1.20', 'wss://botark-m.haisiku.com'])
    })
  })

  it('rejects every unpaired HTTP request with 401, whatever proxy headers it carries', async () => {
    await withServer(async (base) => {
      const cases: Array<[string, string, Record<string, string>]> = [
        ['GET', '/api/mobile/v1/snapshot', {}],
        ['GET', '/api/mobile/v1/snapshot', { Authorization: 'Bearer not-a-device-token' }],
        ['GET', '/api/mobile/v1/snapshot', { Authorization: 'Basic YWRtaW46YWRtaW4=' }],
        ['POST', '/api/mobile/v1/bots/bot_1/send', {}],
        ['POST', '/api/mobile/v1/bots/bot_1/stop', {}],
        ['POST', '/api/mobile/v1/bots/bot_1/messages/m1/recall', {}],
        ['POST', '/api/mobile/v1/approvals/acc/ap1', { Authorization: 'Bearer ' }]
      ]
      for (const [method, path, extra] of cases) {
        const res = await fetch(base + path, {
          method,
          headers: { ...RELAY_HEADERS, ...extra, 'Content-Type': 'application/json' },
          body: method === 'POST' ? JSON.stringify({ text: 'hi', clientMessageId: 'c1' }) : undefined
        })
        expect(res.status, `${method} ${path}`).toBe(401)
      }
    })
  })

  it('refuses pairing with a wrong or empty pair token', async () => {
    await withServer(async (base, srv) => {
      for (const pairToken of ['', 'guess', `${srv.getState().fingerprint}`]) {
        const res = await fetch(`${base}/api/mobile/v1/pair`, {
          method: 'POST',
          headers: { ...RELAY_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({ pairToken, deviceName: 'Attacker' })
        })
        expect(res.status).toBe(401)
      }
      expect(srv.getState().devices).toHaveLength(0)
    })
  })

  it('rejects unpaired WebSocket upgrades (no token, bad query token, bad Bearer)', async () => {
    await withServer(async (base) => {
      const ws = base.replace('http://', 'ws://') + '/api/mobile/v1/ws'
      expect(await wsStatus(ws, RELAY_HEADERS)).toBe(401)
      expect(await wsStatus(`${ws}?token=forged`, RELAY_HEADERS)).toBe(401)
      expect(await wsStatus(ws, { ...RELAY_HEADERS, Authorization: 'Bearer forged' })).toBe(401)
    })
  })
})
