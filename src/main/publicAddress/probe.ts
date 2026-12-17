import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

/**
 * GOXF #122 连通测试：本地服务在一次性路径上应答，BotArk 再从公网地址去请求，能回到本机就算通。
 * 探针路径只在测试期间有效，内容不含任何密钥。
 */

export const PROBE_PREFIX = '/.well-known/botark-probe/'

export function newProbeNonce(): string {
  return randomBytes(16).toString('hex')
}

export function probeBody(nonce: string): string {
  return `botark-probe:${nonce}`
}

/** 本地 HTTP 服务里调用：命中当前探针就应答并返回 true。 */
export function answerProbe(req: IncomingMessage, res: ServerResponse, nonce: string | undefined): boolean {
  if (!nonce || req.method !== 'GET') return false
  const pathname = (req.url ?? '/').split('?')[0] ?? '/'
  if (pathname !== `${PROBE_PREFIX}${nonce}`) return false
  const body = Buffer.from(probeBody(nonce), 'utf8')
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': String(body.byteLength), 'Cache-Control': 'no-store' })
  res.end(body)
  return true
}

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>

export async function probePublicBase(
  publicBase: string,
  nonce: string,
  opts: { fetchImpl?: FetchLike; timeoutMs?: number; attempts?: number; delayMs?: number } = {}
): Promise<{ ok: boolean; ms?: number; error?: string }> {
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike)
  const attempts = Math.max(1, opts.attempts ?? 3)
  const url = `${publicBase.replace(/\/+$/, '')}${PROBE_PREFIX}${nonce}`
  let lastError = '公网地址没有回应'
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, opts.delayMs ?? 2000))
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10_000)
    const started = Date.now()
    try {
      // ngrok 免费版会给浏览器 GET 插警告页，带上这个头跳过。
      const res = await fetchImpl(url, { headers: { 'ngrok-skip-browser-warning': '1', 'User-Agent': 'BotArk-probe' }, signal: controller.signal })
      const text = await res.text()
      if (res.status === 200 && text.trim() === probeBody(nonce)) return { ok: true, ms: Date.now() - started }
      lastError = res.status === 200 ? '公网地址有回应，但不是这台电脑（检查转发目标端口）' : `公网地址返回 HTTP ${res.status}（检查转发是否指向本机端口）`
    } catch (err) {
      lastError = controller.signal.aborted ? '公网地址请求超时' : `访问公网地址失败：${err instanceof Error ? err.message : String(err)}`
    } finally {
      clearTimeout(timer)
    }
  }
  return { ok: false, error: lastError }
}

/** 没开任何入口时测试用：临时起一个只回答探针的本地服务。 */
export async function startProbeServer(port = 0): Promise<{ localUrl: string; port: number; nonce: string; close(): Promise<void> }> {
  const nonce = newProbeNonce()
  const server = createServer((req, res) => {
    if (!answerProbe(req, res, nonce)) {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('本地测试端口不可用')
  }
  return {
    localUrl: `http://127.0.0.1:${address.port}`,
    port: address.port,
    nonce,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.()
        server.close(() => resolve())
      })
  }
}
