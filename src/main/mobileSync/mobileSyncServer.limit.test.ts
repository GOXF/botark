import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { describe, expect, it } from 'vitest'
import { parsePairingUri } from '@shared/mobileSync'
import { MobileSyncServer } from './mobileSyncServer'
import { AUTH_LOCKED_MESSAGE, type AuthLimiterOptions } from './mobileSyncAuthLimiter'

/** #95 加固: failed pairing-code / token checks lock the source out with 429; successes do not count. */
async function withServer(limit: Partial<AuthLimiterOptions>, run: (base: string, srv: MobileSyncServer) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'botark-msync-limit-'))
  const srv = new MobileSyncServer({
    storePath: join(dir, 'devices.json'),
    defaultPort: 0,
    hostName: 'Limit-Test',
    discoverHosts: () => [{ host: '192.168.1.20', kind: 'wifi' }],
    authLimit: limit
  })
  try {
    const state = await srv.start()
    await run(`http://127.0.0.1:${state.port}`, srv)
  } finally {
    await srv.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

const pair = (base: string, pairToken: string) =>
  fetch(`${base}/api/mobile/v1/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pairToken, deviceName: 'Phone', deviceModel: 'Android' })
  })

const realToken = (srv: MobileSyncServer) => parsePairingUri(srv.getState().pairUri ?? '')?.token ?? ''

async function wsStatus(url: string): Promise<number> {
  const ws = new WebSocket(url)
  const [, res] = (await Promise.race([
    once(ws, 'unexpected-response'),
    once(ws, 'open').then(() => [null, { statusCode: 101 }])
  ])) as [unknown, { statusCode?: number }]
  ws.terminate()
  return res.statusCode ?? 0
}

describe('mobile sync auth failure lockout', () => {
  it('locks only /pair with 429 + Retry-After after 10 bad pairing codes, even for the right code', async () => {
    await withServer({}, async (base, srv) => {
      for (let i = 0; i < 10; i++) expect((await pair(base, `guess-${i}`)).status).toBe(401)
      const locked = await pair(base, realToken(srv))
      expect(locked.status).toBe(429)
      expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(290)
      expect(((await locked.json()) as { message: string }).message).toBe(AUTH_LOCKED_MESSAGE)
      expect(srv.getState().devices).toHaveLength(0)
      // Bad tokens elsewhere still get 401 (not 429) while locked; ping stays open.
      const snap = await fetch(`${base}/api/mobile/v1/snapshot`, { headers: { Authorization: 'Bearer forged' } })
      expect(snap.status).toBe(401)
      expect(await wsStatus(base.replace('http://', 'ws://') + '/api/mobile/v1/ws?token=forged')).toBe(401)
      expect((await fetch(`${base}/api/mobile/v1/ping`)).status).toBe(200)
    })
  })

  it('counts bad Bearer / WebSocket tokens, but a paired device keeps working while /pair is locked', async () => {
    await withServer({ maxPerIp: 3, maxGlobal: 100 }, async (base, srv) => {
      expect((await pair(base, 'bad')).status).toBe(401)
      const ok = await pair(base, realToken(srv))
      expect(ok.status).toBe(200)
      const { deviceToken } = (await ok.json()) as { deviceToken: string }
      const ws = base.replace('http://', 'ws://') + '/api/mobile/v1/ws'
      expect(await wsStatus(`${ws}?token=forged`)).toBe(401)
      // Third failure (pair, ws, now Bearer) locks /pair.
      expect((await fetch(`${base}/api/mobile/v1/snapshot`, { headers: { Authorization: 'Bearer forged' } })).status).toBe(401)
      const lockedPair = await pair(base, realToken(srv))
      expect(lockedPair.status).toBe(429)
      expect(Number(lockedPair.headers.get('retry-after'))).toBeGreaterThan(0)
      // Valid token via Bearer, query and WebSocket upgrade still succeeds during the lockout.
      const bearer = await fetch(`${base}/api/mobile/v1/snapshot`, { headers: { Authorization: `Bearer ${deviceToken}` } })
      expect(bearer.status).toBe(200)
      expect(await wsStatus(`${ws}?token=${encodeURIComponent(deviceToken)}`)).toBe(101)
      expect((await fetch(`${base}/api/mobile/v1/ping`)).status).toBe(200)
    })
  })
})
