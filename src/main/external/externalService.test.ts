import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cliFingerprint, type ExternalEvent } from '@shared/externalAgents'
import { ExternalHistory, trimThread, MAX_THREAD_MESSAGES } from './externalHistory'
import { resolveDraft } from './externalConfig'
import { createExternalService, VAULT_PREFIX, type ExternalVault } from './externalService'
import { encodeIpcError } from './externalErrors'

const KEY = 'sk-live-TOPSECRET-abcdef123456'
const node = process.execPath

let secrets: Map<string, string>
let events: ExternalEvent[]
let server: Server | undefined
const vault: ExternalVault = {
  get: async (k) => secrets.get(k) ?? null,
  set: async (k, v) => secrets.set(k, v),
  delete: async (k) => { secrets.delete(k) },
  list: (p) => [...secrets.keys()].filter((k) => k.startsWith(p))
}
function service(history = new ExternalHistory()) {
  return createExternalService({
    vault, history, fetchFor: async () => globalThis.fetch,
    workspaceDir: async () => undefined, emit: (e) => events.push(e)
  })
}
beforeEach(() => { secrets = new Map(); events = [] })
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())))

async function echoServer(status = 200): Promise<{ url: string; bodies: Array<{ messages: Array<{ role: string; content: string }> }> }> {
  const bodies: Array<{ messages: Array<{ role: string; content: string }> }> = []
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      bodies.push(JSON.parse(body))
      if (status !== 200) {
        res.writeHead(status)
        res.end(`echo ${req.headers.authorization}`)
        return
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: `reply#${bodies.length}` } }] })}\n\ndata: [DONE]\n\n`)
    })
  })
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(server!.address() as AddressInfo).port}/v1`, bodies }
}

describe('config & credentials', () => {
  it('keeps the API key in the vault only; public config has a flag', async () => {
    const svc = service()
    const pub = await svc.configure('a1', { kind: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt', apiKey: KEY })
    expect(JSON.stringify(pub)).not.toContain(KEY)
    expect(pub).toMatchObject({ kind: 'openai', hasApiKey: true })
    expect(secrets.get(VAULT_PREFIX + 'a1')).toContain(KEY)
    expect(JSON.stringify(await svc.config('a1'))).not.toContain(KEY)
    expect(await svc.listAccounts()).toEqual(['a1'])
  })
  it('keeps the key on an unrelated edit, but not across a host change', async () => {
    const svc = service()
    await svc.configure('a1', { kind: 'openai', baseUrl: 'https://api.example.com/v1', model: 'gpt', apiKey: KEY })
    expect(await svc.configure('a1', { kind: 'openai', model: 'gpt-2' })).toMatchObject({ hasApiKey: true, model: 'gpt-2' })
    await expect(svc.configure('a1', { kind: 'openai', baseUrl: 'https://evil.example/v1' })).rejects.toThrow(/重新输入/)
  })
  it('rejects plain HTTP to a remote host and URL credentials', () => {
    expect(() => resolveDraft(null, { kind: 'openai', baseUrl: 'http://api.example.com/v1', model: 'm' })).toThrow(/HTTPS/)
    expect(() => resolveDraft(null, { kind: 'openai', baseUrl: 'https://u:p@x.test/v1', model: 'm' })).toThrow(/HTTPS/)
  })
  it('clears a CLI confirmation when the command line changes', async () => {
    const svc = service()
    const draft = { kind: 'cli' as const, command: node, args: ['-e', 'console.log(1)'], input: 'stdin' as const }
    const pub = await svc.configure('c1', draft)
    expect(pub).toMatchObject({ needsConfirm: true })
    if (pub.kind !== 'cli') throw new Error('kind')
    await expect(svc.confirmCommand('c1', 'deadbeef')).rejects.toThrow(/重新确认/)
    const ok = await svc.confirmCommand('c1', cliFingerprint(pub))
    expect(ok).toMatchObject({ needsConfirm: false })
    expect(ok.kind === 'cli' && ok.confirmedAt).toBeGreaterThan(0)
    expect(await svc.configure('c1', { kind: 'cli', timeoutMs: 5000 })).toMatchObject({ needsConfirm: false })
    expect(await svc.configure('c1', { kind: 'cli', args: ['-e', 'console.log(2)'] })).toMatchObject({ needsConfirm: true })
  })
})

describe('chat', () => {
  it('OpenAI: keeps its own history per session; room sends only the increment', async () => {
    const { url, bodies } = await echoServer()
    const svc = service()
    await svc.configure('a1', { kind: 'openai', baseUrl: url, model: 'm', apiKey: KEY, systemPrompt: 'sys' })
    const first = await svc.chat({ accountId: 'a1', requestId: 'r1', conversationId: 'c', text: 'turn one' })
    expect(first.text).toBe('reply#1')
    expect(first.sessionId).toBeTruthy()
    const second = await svc.chat({ accountId: 'a1', requestId: 'r2', conversationId: 'c', sessionId: first.sessionId, text: 'turn two' })
    expect(second.sessionId).toBe(first.sessionId)
    expect(bodies[1].messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'turn one' },
      { role: 'assistant', content: 'reply#1' },
      { role: 'user', content: 'turn two' }
    ])
    expect(events.some((e) => e.type === 'accepted' && e.requestId === 'r1')).toBe(true)
    expect(events.some((e) => e.type === 'progress' && e.text === 'reply#2')).toBe(true)
  })

  it('OpenAI: an upstream body echoing the key never reaches the error (incl. IPC encoding)', async () => {
    const { url } = await echoServer(500)
    const svc = service()
    await svc.configure('a1', { kind: 'openai', baseUrl: url, model: 'm', apiKey: KEY })
    const err = await svc.chat({ accountId: 'a1', requestId: 'r1', conversationId: 'c', text: 'x' }).catch((e) => e)
    expect(err.message).toBe('外部 API HTTP 500')
    const wire = encodeIpcError(err)
    expect(wire.message).toBe('[external:http] 外部 API HTTP 500')
    expect(JSON.stringify(events) + wire.message + String(err.stack)).not.toContain(KEY)
  })

  it('CLI: refuses to run before confirmation, then runs once confirmed', async () => {
    const svc = service()
    const pub = await svc.configure('c1', { kind: 'cli', command: node, args: ['-e', 'console.log("echo:"+process.argv[1])', '{prompt}'], input: 'arg' })
    const err = await svc.chat({ accountId: 'c1', requestId: 'r1', conversationId: 'c', text: 'hi' }).catch((e) => e)
    expect(err.code).toBe('needs-confirm')
    if (pub.kind !== 'cli') throw new Error('kind')
    await svc.confirmCommand('c1', cliFingerprint(pub))
    const ok = await svc.chat({ accountId: 'c1', requestId: 'r2', conversationId: 'c', text: 'hi; ls' })
    expect(ok.text).toBe('echo:hi; ls')
    expect(ok.sessionId).toBeUndefined()
  })

  it('CLI: cancel by request id stops the process', async () => {
    const svc = service()
    const pub = await svc.configure('c1', { kind: 'cli', command: node, args: ['-e', 'setInterval(()=>{},1000)'], input: 'stdin' })
    if (pub.kind !== 'cli') throw new Error('kind')
    await svc.confirmCommand('c1', cliFingerprint(pub))
    const run = svc.chat({ accountId: 'c1', requestId: 'r1', conversationId: 'c', text: 'x' })
    await new Promise((r) => setTimeout(r, 200))
    await svc.cancel('c1', 'r1')
    expect((await run.catch((e) => e)).code).toBe('cancelled')
  })

  it('remove deletes config, key and history', async () => {
    const history = new ExternalHistory()
    history.append('a1', 's1', [{ role: 'user', content: 'u' }, { role: 'assistant', content: 'a' }])
    const svc = service(history)
    await svc.configure('a1', { kind: 'openai', baseUrl: 'https://x.test/v1', model: 'm', apiKey: KEY })
    await svc.remove('a1')
    expect([...secrets.keys()]).toEqual([])
    expect(history.snapshot()).toEqual({})
  })
})

describe('history', () => {
  it('never hands a thread to another account and trims to the caps', () => {
    const h = new ExternalHistory()
    h.append('a', 's', [{ role: 'user', content: 'u' }, { role: 'assistant', content: 'r' }])
    expect(h.open('b', 's').fresh).toBe(true)
    expect(h.open('a', 's').messages).toHaveLength(2)
    const many = Array.from({ length: MAX_THREAD_MESSAGES + 5 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: String(i) }))
    const trimmed = trimThread(many)
    expect(trimmed.length).toBeLessThanOrEqual(MAX_THREAD_MESSAGES)
    expect(trimmed[0].role).toBe('user')
  })
})
