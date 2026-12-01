/** GOXF: a tiny Chrome DevTools client for scripts/goxf-fixture.mjs (same approach as scripts/smoke). */
import WebSocket from 'ws'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function waitFor(fn, timeoutMs, label) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const value = await fn().catch(() => undefined)
    if (value) return value
    await sleep(150)
  }
  throw new Error(`等待超时：${label}`)
}

export async function connect(url) {
  const ws = new WebSocket(url)
  await new Promise((ok, fail) => { ws.once('open', ok); ws.once('error', fail) })
  let id = 0
  const pending = new Map()
  const exceptions = []
  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw))
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) fail(new Error(msg.error.message))
      else ok(msg.result)
    } else if (msg.method === 'Runtime.exceptionThrown') {
      exceptions.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text)
    }
  })
  const send = (method, params = {}) => new Promise((ok, fail) => {
    const n = ++id
    pending.set(n, { ok, fail })
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'evaluate failed')
    return res.result?.value
  }
  return { send, evaluate, exceptions, close: () => ws.close() }
}
