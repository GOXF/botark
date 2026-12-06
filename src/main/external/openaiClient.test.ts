import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import type { ExternalOpenAiConfig } from '@shared/externalAgents'
import { ExternalRunError } from './externalErrors'
import { ChatCompletionStream, completionsUrl, parseCompletionBody, runOpenAiTurn } from './openaiClient'

const KEY = 'sk-test-SECRET-0123456789'
const frame = (value: unknown) => 'data: ' + JSON.stringify(value) + '\n\n'
const delta = (content: string) => frame({ choices: [{ delta: { content } }] })

let server: Server | undefined
afterEach(() => new Promise<void>((done) => (server ? server.close(() => done()) : done())))

/** Local fake OpenAI endpoint; `handler` sees each request. */
async function fake(handler: (req: IncomingMessage, res: ServerResponse, body: string) => void): Promise<string> {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => handler(req, res, body))
  })
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r))
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}/v1`
}

function config(baseUrl: string, patch: Partial<ExternalOpenAiConfig> = {}): ExternalOpenAiConfig {
  return { kind: 'openai', name: 't', baseUrl, model: 'm1', systemPrompt: '', stream: true, timeoutMs: 5000, ...patch }
}

describe('ChatCompletionStream (SSE)', () => {
  it('joins deltas across arbitrary chunk boundaries, CRLF and keepalives', () => {
    const s = new ChatCompletionStream()
    const wire = ': keepalive\r\n\r\n' + delta('Hel') + delta('lo') + frame({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + 'data: [DONE]\n\n'
    for (let i = 0; i < wire.length; i += 3) s.feed(wire.slice(i, i + 3))
    s.end()
    expect(s.text).toBe('Hello')
    expect(s.done).toBe(true)
    expect(s.finishReason).toBe('stop')
  })
  it('ignores frames after [DONE] and non-JSON payloads', () => {
    const s = new ChatCompletionStream()
    s.feed('data: not-json\n\n' + delta('a') + 'data: [DONE]\n\n' + delta('b'))
    expect(s.text).toBe('a')
  })
  it('handles a final frame without a trailing blank line', () => {
    const s = new ChatCompletionStream()
    s.feed('data: {"choices":[{"delta":{"content":"x"}}]}')
    expect(s.text).toBe('')
    s.end()
    expect(s.text).toBe('x')
  })
  it('turns an in-stream error frame into a generic error without its text', () => {
    const s = new ChatCompletionStream()
    expect(() => s.feed(frame({ error: { message: 'bad key ' + KEY } }))).toThrowError(/流中返回错误/)
    try { s.feed('') } catch { /* already thrown */ }
  })
})

describe('helpers', () => {
  it('builds the completions URL', () => {
    expect(completionsUrl('https://x.test/v1/')).toBe('https://x.test/v1/chat/completions')
    expect(completionsUrl('https://x.test/v1/chat/completions')).toBe('https://x.test/v1/chat/completions')
  })
  it('parses a non-streaming body', () => {
    expect(parseCompletionBody({ choices: [{ message: { content: 'hi' } }] })).toBe('hi')
    expect(() => parseCompletionBody({})).toThrow(ExternalRunError)
  })
})

describe('runOpenAiTurn against a local fake server', () => {
  it('streams, sends Bearer + model + messages, and reports deltas', async () => {
    let seen: { auth?: string; body?: Record<string, unknown>; path?: string } = {}
    const base = await fake((req, res, body) => {
      seen = { auth: req.headers.authorization, body: JSON.parse(body), path: req.url }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(delta('你'))
      setTimeout(() => { res.write(delta('好')); res.end('data: [DONE]\n\n') }, 20)
    })
    const deltas: string[] = []
    const text = await runOpenAiTurn({
      config: config(base, { temperature: 0.2 }), apiKey: KEY, fetch: globalThis.fetch,
      messages: [{ role: 'user', content: 'q' }], onDelta: (t) => deltas.push(t)
    })
    expect(text).toBe('你好')
    expect(deltas.at(-1)).toBe('你好')
    expect(seen.path).toBe('/v1/chat/completions')
    expect(seen.auth).toBe(`Bearer ${KEY}`)
    expect(seen.body).toMatchObject({ model: 'm1', stream: true, temperature: 0.2, messages: [{ role: 'user', content: 'q' }] })
  })

  it('reads a JSON reply when stream is off', async () => {
    const base = await fake((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: 'plain' } }] }))
    })
    expect(await runOpenAiTurn({ config: config(base, { stream: false }), apiKey: KEY, fetch: globalThis.fetch, messages: [] }))
      .toBe('plain')
  })

  it('times out a silent stream', async () => {
    const base = await fake((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(': open\n\n') // then silence
    })
    const started = Date.now()
    const err = await runOpenAiTurn({ config: config(base, { timeoutMs: 1000 }), apiKey: KEY, fetch: globalThis.fetch, messages: [] })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ExternalRunError)
    expect(err.code).toBe('timeout')
    expect(Date.now() - started).toBeLessThan(4000)
  })

  it('cancels mid-stream via the caller signal', async () => {
    const base = await fake((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(delta('partial'))
    })
    const controller = new AbortController()
    const run = runOpenAiTurn({
      config: config(base), apiKey: KEY, fetch: globalThis.fetch, messages: [], signal: controller.signal,
      onDelta: () => controller.abort()
    })
    const err = await run.catch((e) => e)
    expect(err.code).toBe('cancelled')
  })

  it('never relays an upstream error body (which may echo the key)', async () => {
    const base = await fake((req, res) => {
      res.writeHead(401, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: `Incorrect API key provided: ${req.headers.authorization}` } }))
    })
    const err = await runOpenAiTurn({ config: config(base), apiKey: KEY, fetch: globalThis.fetch, messages: [] }).catch((e) => e)
    expect(err.code).toBe('http')
    expect(err.message).toBe('外部 API HTTP 401')
    expect(String(err.message) + String(err.stack)).not.toContain(KEY)
  })

  it('redacts the key even if a fetch implementation puts it in an error', async () => {
    const leaky = async () => { throw new ExternalRunError('network', `boom Authorization: Bearer ${KEY} / ${KEY}`) }
    const err = await runOpenAiTurn({ config: config('http://127.0.0.1:1/v1'), apiKey: KEY, fetch: leaky, messages: [] })
      .catch((e) => e)
    expect(err.message).not.toContain(KEY)
  })

  it('reports an unreachable host as a network error', async () => {
    const err = await runOpenAiTurn({ config: config('http://127.0.0.1:1/v1'), apiKey: KEY, fetch: globalThis.fetch, messages: [] })
      .catch((e) => e)
    expect(err.code).toBe('network')
    expect(err.message).not.toContain(KEY)
  })
})
