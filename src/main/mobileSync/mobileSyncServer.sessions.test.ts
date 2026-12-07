import { describe, expect, it } from 'vitest'
import { parsePairingUri, type MobileRelayCommand, type MobileWorkspaceSnapshot } from '@shared/mobileSync'
import { optionKey, type MobileQuery } from '@shared/mobileSyncSessions'
import { MobileSyncServer } from './mobileSyncServer'

// GOXF #94: session list / history pages, first-come option & approval answers, and old clients.

async function paired(server: MobileSyncServer) {
  const { port, pairUri } = await server.start()
  const base = `http://127.0.0.1:${port}`
  const res = await fetch(`${base}/api/mobile/v1/pair`, { method: 'POST', body: JSON.stringify({ pairToken: parsePairingUri(pairUri!)?.token }) })
  const { deviceToken } = await res.json() as { deviceToken: string }
  const call = async (method: 'GET' | 'POST', path: string, body?: unknown, caps?: string) => {
    const r = await fetch(`${base}/api/mobile/v1/${path}`, {
      method,
      headers: { Authorization: `Bearer ${deviceToken}`, ...(caps ? { 'x-botark-caps': caps } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    return { status: r.status, body: await r.json() as Record<string, any> }
  }
  return call
}

const snapshot = (): MobileWorkspaceSnapshot => ({
  version: 1, updatedAtMs: 0, hostName: 'h', selectedBotId: 'b1', groups: [], bots: [], accounts: {},
  approvals: { acc: [{ id: 'ap1', status: 'pending', title: '访问 github.com' }] },
  messages: { b1: [{ id: 'm1', botId: 'b1', accountId: 'acc', role: 'bot', text: '靠窗还是过道？', createdAt: 0, options: [{ widgetId: 'w1', options: ['靠窗', '过道'] }] }] }
})

function serverWith(commands: MobileRelayCommand[], queries: MobileQuery[] = []) {
  const server = new MobileSyncServer({
    defaultPort: 0,
    onCommand: (cmd) => commands.push(cmd),
    onQuery: async (q) => {
      queries.push(q)
      if (q.kind === 'listSessions') {
        return { ok: true, activeSessionId: 's0', sessions: Array.from({ length: 25 }, (_, i) => ({ id: `s${i}`, title: `会话 ${i}`, updatedAt: 1000 - i })) }
      }
      return { ok: true, messages: Array.from({ length: 70 }, (_, i) => ({ id: `h${i}`, botId: q.botId, accountId: 'acc', role: 'user' as const, text: `${i}`, createdAt: i })) }
    }
  })
  server.updateSnapshot(snapshot(), false)
  return server
}

describe('MobileSyncServer #94 sessions', () => {
  it('pages the session list from one cached fetch', async () => {
    const queries: MobileQuery[] = []
    const server = serverWith([], queries)
    try {
      const call = await paired(server)
      const first = await call('GET', 'bots/b1/sessions?limit=20')
      expect(first.body).toMatchObject({ ok: true, total: 25, nextOffset: 20, activeSessionId: 's0' })
      expect(first.body.sessions[0].id).toBe('s0')
      const second = await call('GET', 'bots/b1/sessions?offset=20&limit=20')
      expect(second.body.sessions).toHaveLength(5)
      expect(second.body.nextOffset).toBeNull()
      expect(queries).toHaveLength(1)
      expect((await call('GET', 'bots/b1/sessions?q=会话%2024')).body.total).toBe(1)
    } finally { await server.stop() }
  })

  it('pages history newest first, then older with before', async () => {
    const server = serverWith([])
    try {
      const call = await paired(server)
      const last = await call('GET', 'bots/b1/sessions/s3/messages?limit=40')
      expect(last.body).toMatchObject({ ok: true, start: 30, total: 70 })
      const older = await call('GET', `bots/b1/sessions/s3/messages?before=${last.body.start}&limit=40`)
      expect(older.body.start).toBe(0)
      expect(older.body.messages).toHaveLength(30)
    } finally { await server.stop() }
  })

  it('reports 501 when the desktop cannot list sessions', async () => {
    const server = new MobileSyncServer({ defaultPort: 0 })
    try {
      const call = await paired(server)
      expect((await call('GET', 'bots/b1/sessions')).status).toBe(501)
    } finally { await server.stop() }
  })

  it('records what the phone is viewing in the desktop state', async () => {
    const server = serverWith([])
    try {
      const call = await paired(server)
      await call('POST', 'bots/b1/viewing', { sessionId: 's7' })
      expect(server.getState().phoneViewing).toEqual([{ botId: 'b1', sessionId: 's7' }])
      await call('POST', 'bots/b1/viewing', { sessionId: null })
      expect(server.getState().phoneViewing).toEqual([])
    } finally { await server.stop() }
  })
})

describe('MobileSyncServer #94 first answer wins', () => {
  it('runs an option once; a repeat click gets the stored answer', async () => {
    const commands: MobileRelayCommand[] = []
    const server = serverWith(commands)
    try {
      const call = await paired(server)
      const a = await call('POST', 'bots/b1/messages/m1/options/w1', { text: '靠窗', index: 0 })
      expect(a.body).toMatchObject({ ok: true, already: false, record: { answer: '靠窗', by: 'phone' } })
      const b = await call('POST', 'bots/b1/messages/m1/options/w1', { text: '过道', index: 1 })
      expect(b.body).toMatchObject({ ok: true, already: true, record: { answer: '靠窗', by: 'phone' } })
      expect(commands).toEqual([{ kind: 'pickOption', botId: 'b1', messageId: 'm1', widgetId: 'w1', text: '靠窗', index: 0 }])
      // The desktop clicking afterwards loses too.
      expect(server.claimInteraction(optionKey('b1', 'm1', 'w1'), '过道')).toMatchObject({ won: false, record: { by: 'phone' } })
    } finally { await server.stop() }
  })

  it('a desktop click first makes the phone show the desktop answer and run nothing', async () => {
    const commands: MobileRelayCommand[] = []
    const server = serverWith(commands)
    try {
      const call = await paired(server)
      expect(server.claimInteraction(optionKey('b1', 'm1', 'w1'), '过道').won).toBe(true)
      const r = await call('POST', 'bots/b1/messages/m1/options/w1', { text: '靠窗', index: 0 })
      expect(r.body).toMatchObject({ already: true, record: { answer: '过道', by: 'desktop' } })
      expect(commands).toEqual([])
    } finally { await server.stop() }
  })

  it('rejects unknown widgets and empty answers', async () => {
    const server = serverWith([])
    try {
      const call = await paired(server)
      expect((await call('POST', 'bots/b1/messages/m1/options/nope', { text: 'x', index: 0 })).status).toBe(404)
      expect((await call('POST', 'bots/b1/messages/m1/options/w1', { text: '  ' })).status).toBe(400)
    } finally { await server.stop() }
  })

  it('decides an approval once; the second click returns the first decision', async () => {
    const commands: MobileRelayCommand[] = []
    const server = serverWith(commands)
    try {
      const call = await paired(server)
      const a = await call('POST', 'approvals/acc/ap1', { platformId: 'meta-muse', decision: 'allow_once' })
      expect(a.body).toMatchObject({ ok: true, already: false, record: { answer: 'allow_once', by: 'phone', label: '访问 github.com' } })
      const b = await call('POST', 'approvals/acc/ap1', { platformId: 'meta-muse', decision: 'deny' })
      expect(b.body).toMatchObject({ ok: true, already: true, record: { answer: 'allow_once' } })
      expect(commands.filter((c) => c.kind === 'decideApproval')).toHaveLength(1)
    } finally { await server.stop() }
  })
})

describe('MobileSyncServer #94 compatibility', () => {
  it('old clients get the snapshot without options / interactions; new ones get both', async () => {
    const server = serverWith([])
    try {
      const call = await paired(server)
      await call('POST', 'bots/b1/messages/m1/options/w1', { text: '靠窗', index: 0 })
      const old = (await call('GET', 'snapshot')).body.snapshot
      expect(old.messages.b1[0].options).toBeUndefined()
      expect(old.interactions).toBeUndefined()
      expect(old.caps).toBeUndefined()
      const fresh = (await call('GET', 'snapshot', undefined, 'open-platforms,sessions-widgets')).body.snapshot
      expect(fresh.messages.b1[0].options[0].widgetId).toBe('w1')
      expect(fresh.caps).toEqual(['sessions-widgets', 'mcp-control'])
      expect(Object.values(fresh.interactions)).toMatchObject([{ answer: '靠窗', by: 'phone' }])
    } finally { await server.stop() }
  })
})
