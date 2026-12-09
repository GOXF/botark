import { describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { parsePairingUri, type MobileSendCommand, type MobileWorkspaceSnapshot } from '@shared/mobileSync'
import { MobileSyncServer } from './mobileSyncServer'

// GOXF #96: /mcp over HTTP, phone routes enforce the lowering-only rule, old phones see nothing new.

const snapshot = (): MobileWorkspaceSnapshot => ({
  version: 1, updatedAtMs: 0, hostName: 'h', selectedBotId: 'b1', groups: [], accounts: {}, approvals: {},
  bots: [{ id: 'b1', platformId: 'gemini', name: 'Gemini 研究员', activeSessionId: 's1', lastActivityAt: 0 } as MobileWorkspaceSnapshot['bots'][number]],
  messages: { b1: [{ id: 'm1', botId: 'b1', accountId: 'a', role: 'bot', text: '你好', createdAt: 1 }] }
})

async function setup(sends: MobileSendCommand[] = []) {
  const server = new MobileSyncServer({
    defaultPort: 0,
    onSendMessage: async (c) => (sends.push(c), { ok: true, messageId: c.clientMessageId }),
    authLimit: { maxPerIp: 3, maxGlobal: 100 }
  })
  server.updateSnapshot(snapshot(), false)
  const { port, pairUri } = await server.start()
  const base = `http://127.0.0.1:${port}`
  const pair = await fetch(`${base}/api/mobile/v1/pair`, { method: 'POST', body: JSON.stringify({ pairToken: parsePairingUri(pairUri!)?.token }) })
  const { deviceToken } = await pair.json() as { deviceToken: string }
  const phone = async (method: 'GET' | 'POST', path: string, body?: unknown, caps = 'open-platforms,sessions-widgets,mcp-control') => {
    const r = await fetch(`${base}/api/mobile/v1/${path}`, {
      method, headers: { Authorization: `Bearer ${deviceToken}`, 'x-botark-caps': caps },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    return { status: r.status, body: await r.json() as Record<string, any> }
  }
  let session = ''
  const rpc = async (method: string, params: unknown = {}, token = server.mcp.control.revealToken()) => {
    const r = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(session ? { 'Mcp-Session-Id': session } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    })
    session = r.headers.get('mcp-session-id') ?? session
    return { status: r.status, body: await r.json() as Record<string, any> }
  }
  const tool = async (name: string, args: Record<string, unknown> = {}) => (await rpc('tools/call', { name, arguments: args })).body.result
  return { server, base, deviceToken, phone, rpc, tool }
}

describe('MobileSyncServer #96 MCP', () => {
  it('is off by default; turned on by the desktop it lists bots and refuses sends while read-only', async () => {
    const { server, rpc, tool } = await setup()
    try {
      expect((await rpc('initialize', { clientInfo: { name: 'Claude' } })).status).toBe(403)
      server.mcp.control.update({ enabled: true }, 'desktop')
      const init = await rpc('initialize', { clientInfo: { name: 'Claude' } })
      expect(init.body.result.capabilities).toEqual({ tools: {} })
      expect((await rpc('tools/list')).body.result.tools.map((t: { name: string }) => t.name)).toContain('send_message')
      expect(JSON.parse((await tool('list_bots')).content[0].text)[0]).toMatchObject({ botId: 'b1', name: 'Gemini 研究员' })
      expect(await tool('send_message', { botId: 'b1', text: 'hi' })).toMatchObject({ isError: true })
      expect(server.getState().mcp?.clients[0]?.name).toBe('Claude')
    } finally { await server.stop() }
  })

  it('a phone cannot turn MCP on or raise it (server-side, not just the UI)', async () => {
    const { server, phone } = await setup()
    try {
      expect((await phone('POST', 'mcp/settings', { enabled: true })).status).toBe(403)
      server.mcp.control.update({ enabled: true }, 'desktop')
      const raise = await phone('POST', 'mcp/settings', { access: 'send' })
      expect(raise).toMatchObject({ status: 403, body: { ok: false } })
      server.mcp.control.update({ access: 'send' }, 'desktop')
      expect((await phone('POST', 'mcp/settings', { askEach: false })).status).toBe(403)
      expect((await phone('POST', 'mcp/settings', { access: 'read' })).body.mcp.settings.access).toBe('read')
    } finally { await server.stop() }
  })

  it('a send waits for 允许; the phone answers first, the desktop gets the same answer, one message goes out with its source', async () => {
    const sends: MobileSendCommand[] = []
    const { server, phone, rpc, tool } = await setup(sends)
    try {
      server.mcp.control.update({ enabled: true, access: 'send' }, 'desktop')
      await rpc('initialize', { clientInfo: { name: 'Claude' } })
      const call = tool('send_message', { botId: 'b1', text: '第二节压到 150 字' })
      await new Promise((r) => setTimeout(r, 50))
      const pending = (await phone('GET', 'mcp')).body.mcp.pending
      expect(pending[0]).toMatchObject({ client: 'Claude', botName: 'Gemini 研究员', text: '第二节压到 150 字' })
      const yes = await phone('POST', `mcp/confirm/${pending[0].id}`, { allow: true })
      expect(yes.body).toMatchObject({ already: false, record: { allow: true, by: 'phone' } })
      expect(server.mcp.control.decide(pending[0].id, false, 'desktop')).toMatchObject({ already: true, record: { by: 'phone' } })
      expect(await call).not.toHaveProperty('isError')
      expect(sends).toHaveLength(1)
      expect(sends[0]!.via).toMatchObject({ client: 'Claude', approvedBy: 'phone' })
      expect(server.getState().mcp?.log[0]).toMatchObject({ text: '发消息给 Gemini 研究员', tag: '手机上允许' })
    } finally { await server.stop() }
  })

  it('after 换新 the old token is refused and shows up as 用旧口令; repeated bad tokens get 429', async () => {
    const { server, rpc } = await setup()
    try {
      server.mcp.control.update({ enabled: true }, 'desktop')
      const old = server.mcp.control.revealToken()
      expect((await rpc('initialize', {}, old)).status).toBe(200)
      server.mcp.control.rotateToken()
      const stale = await rpc('tools/list', {}, old)
      expect(stale.status).toBe(401)
      expect(stale.body.error.message).toContain('换新')
      expect(server.getState().mcp?.staleToken?.count).toBe(1)
      await rpc('tools/list', {}, 'x')
      await rpc('tools/list', {}, 'y')
      expect((await rpc('tools/list', {}, 'z')).status).toBe(429)
      expect((await rpc('initialize', {})).status).toBe(200) // a valid token still works while locked
    } finally { await server.stop() }
  })

  it('protocol: caps advertise mcp-control; mcp events only reach phones that send the cap', async () => {
    const { server, base, deviceToken, phone } = await setup()
    try {
      expect((await phone('GET', 'snapshot')).body.snapshot.caps).toContain('mcp-control')
      const open = (caps: string) => new Promise<string[]>((resolve) => {
        const types: string[] = []
        const ws = new WebSocket(`${base.replace('http', 'ws')}/api/mobile/v1/ws?token=${deviceToken}&caps=${caps}`)
        ws.on('message', (raw) => types.push(JSON.parse(String(raw)).type))
        setTimeout(() => { server.mcp.control.update({ enabled: true }, 'desktop') }, 150)
        setTimeout(() => { ws.close(); resolve(types) }, 350)
      })
      expect(await open('open-platforms,sessions-widgets,mcp-control')).toContain('mcp')
      expect(await open('open-platforms')).not.toContain('mcp')
    } finally { await server.stop() }
  })
})
