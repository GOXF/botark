import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { PublicAddressMode } from '@shared/publicAddress'
import { answerProbe } from './probe'
import type { TunnelHandle } from './tunnels'

/**
 * GOXF #122 二期统一网关：一个本地监听 + 一条隧道，按路径前缀分给各入口
 * （/mcp 调度连接器、/control MCP 控制、/portal/<id> 工作区门户）。
 * 没挂任何入口时整体关闭；没挂上的路径一律 404。
 */

export type GatewayHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

export interface GatewayMountOptions {
  /** 以 / 开头、不以 / 结尾，如 /mcp、/portal/abc。 */
  prefix: string
  handler: GatewayHandler
  /** true：转给 handler 前去掉前缀（门户的页面用相对根路径）。默认 false。 */
  strip?: boolean
  /** 网关被整体停掉（换方式、隧道断开）时通知挂载方。 */
  onClosed?: () => void
  /**
   * 挂载方放弃（停止、切换方式、清除账号）：还没挂上时立刻撤下这个前缀；
   * 撤完没有别的入口就取消网关启动（结束隧道进程、关掉本地监听），mount 随之失败。
   */
  signal?: AbortSignal
}

export interface GatewayMount {
  readonly prefix: string
  /** 公网地址 + 前缀。 */
  readonly url: string
  readonly publicBase: string
  readonly mode: PublicAddressMode
  unmount(): Promise<void>
}

export interface GatewayDeps {
  /** 起隧道；返回 null 表示只在本机（测试）。signal 中止时应尽快结束隧道进程并失败。 */
  startTunnel: (localUrl: string, signal?: AbortSignal) => Promise<TunnelHandle | null>
  port?: () => number | undefined
  /** 每个转发出去的请求，供本机用量计数。 */
  onRequest?: (info: { prefix: string; bytesIn: number }) => void
  onChange?: () => void
}

interface Mounted extends GatewayMountOptions {
  id: number
}

interface Running {
  server: Server
  tunnel: TunnelHandle | null
  localUrl: string
  publicBase: string
  mode: PublicAddressMode
}

export function normalizePrefix(prefix: string): string {
  const clean = `/${prefix.trim().replace(/^\/+|\/+$/g, '')}`
  if (clean === '/' || !/^\/[A-Za-z0-9._~\-/]+$/.test(clean) || clean.includes('//') || clean.includes('/.')) {
    throw new Error(`invalid gateway prefix: ${prefix}`)
  }
  return clean
}

/** 最长前缀匹配；返回去掉前缀后的路径（含查询串）。 */
export function matchMount<T extends { prefix: string }>(mounts: Iterable<T>, rawUrl: string | undefined): { mount: T; rest: string } | null {
  const url = rawUrl ?? '/'
  const q = url.indexOf('?')
  const pathname = q >= 0 ? url.slice(0, q) : url
  const query = q >= 0 ? url.slice(q) : ''
  let best: T | null = null
  for (const m of mounts) {
    if (pathname === m.prefix || pathname.startsWith(`${m.prefix}/`)) {
      if (!best || m.prefix.length > best.prefix.length) best = m
    }
  }
  if (!best) return null
  const rest = pathname.slice(best.prefix.length) || '/'
  return { mount: best, rest: `${rest}${query}` }
}

/** 关监听并断开保持中的连接（否则 keep-alive 连接会让 close 等到超时）。 */
function closeServer(server: Server): Promise<void> {
  return new Promise<void>((resolve) => {
    server.close(() => resolve())
    server.closeAllConnections?.()
  })
}

export class PublicGateway {
  private readonly mounts = new Map<string, Mounted>()
  private running: Running | null = null
  private starting: Promise<Running> | null = null
  /** 正在进行的启动；所有挂载方都放弃时用它取消。 */
  private startAbort: AbortController | null = null
  private seq = 0
  /** 连通测试用的一次性探针。 */
  probeNonce: string | undefined

  constructor(private readonly deps: GatewayDeps) {}

  get isRunning(): boolean {
    return Boolean(this.running)
  }

  get publicBase(): string | undefined {
    return this.running?.publicBase
  }

  get mode(): PublicAddressMode | undefined {
    return this.running?.mode
  }

  get prefixes(): string[] {
    return [...this.mounts.keys()].sort()
  }

  async mount(opts: GatewayMountOptions): Promise<GatewayMount> {
    const prefix = normalizePrefix(opts.prefix)
    if (this.mounts.has(prefix)) throw new Error(`gateway prefix already mounted: ${prefix}`)
    const { signal } = opts
    if (signal?.aborted) throw new Error('网关挂载已取消')
    const entry: Mounted = { ...opts, prefix, id: ++this.seq }
    this.mounts.set(prefix, entry)
    const onAbort = (): void => {
      if (this.mounts.get(prefix)?.id === entry.id) this.mounts.delete(prefix)
      if (this.mounts.size === 0) this.startAbort?.abort()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    let run: Running
    try {
      run = await this.ensureRunning()
    } catch (error) {
      if (this.mounts.get(prefix)?.id === entry.id) this.mounts.delete(prefix)
      throw error
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
    if (signal?.aborted) {
      // 启动在别的入口还在时照常完成了，但这个挂载方已经放弃。
      if (this.mounts.get(prefix)?.id === entry.id) this.mounts.delete(prefix)
      if (this.mounts.size === 0) await this.stop(false)
      throw new Error('网关挂载已取消')
    }
    this.deps.onChange?.()
    return {
      prefix,
      url: `${run.publicBase}${prefix}`,
      publicBase: run.publicBase,
      mode: run.mode,
      unmount: async () => {
        if (this.mounts.get(prefix)?.id !== entry.id) return
        this.mounts.delete(prefix)
        if (this.mounts.size === 0) await this.stop(false)
        this.deps.onChange?.()
      }
    }
  }

  isMounted(prefix: string): boolean {
    return this.mounts.has(prefix)
  }

  /** 整体停掉（换方式时用）：所有挂载方收到 onClosed。 */
  async stop(notify = true): Promise<void> {
    const run = this.running
    this.running = null
    const mounted = [...this.mounts.values()]
    if (notify) this.mounts.clear()
    if (run) {
      run.tunnel?.stop()
      await closeServer(run.server)
    }
    if (notify) for (const m of mounted) m.onClosed?.()
    this.deps.onChange?.()
  }

  private ensureRunning(): Promise<Running> {
    if (this.running) return Promise.resolve(this.running)
    if (!this.starting) {
      this.starting = this.start().finally(() => {
        this.starting = null
      })
    }
    return this.starting
  }

  private async start(): Promise<Running> {
    const abort = new AbortController()
    this.startAbort = abort
    try {
      return await this.startOnce(abort.signal)
    } finally {
      if (this.startAbort === abort) this.startAbort = null
    }
  }

  private async startOnce(signal: AbortSignal): Promise<Running> {
    const server = createServer((req, res) => {
      void this.route(req, res)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(this.deps.port?.() ?? 0, '127.0.0.1', () => resolve())
    })
    const address = server.address()
    if (!address || typeof address === 'string') {
      server.close()
      throw new Error('本地网关端口不可用')
    }
    const localUrl = `http://127.0.0.1:${address.port}`
    let tunnel: TunnelHandle | null
    try {
      if (signal.aborted) throw new Error('网关启动已取消')
      tunnel = await this.deps.startTunnel(localUrl, signal)
      if (signal.aborted) {
        tunnel?.stop()
        throw new Error('网关启动已取消')
      }
    } catch (error) {
      await closeServer(server)
      throw error
    }
    const run: Running = {
      server,
      tunnel,
      localUrl,
      publicBase: tunnel?.publicBase ?? localUrl,
      mode: tunnel?.mode ?? 'temporary'
    }
    this.running = run
    tunnel?.onExit(() => {
      if (this.running === run) void this.stop(true)
    })
    return run
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (answerProbe(req, res, this.probeNonce)) return
    const hit = matchMount(this.mounts.values(), req.url)
    if (!hit) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end('{"error":"not_found"}')
      return
    }
    const { mount, rest } = hit
    this.deps.onRequest?.({ prefix: mount.prefix, bytesIn: Number(req.headers['content-length'] ?? 0) || 0 })
    if (mount.strip) req.url = rest
    try {
      await mount.handler(req, res)
    } catch {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end('{"error":"internal_error"}')
      } else {
        res.end()
      }
    }
  }
}
