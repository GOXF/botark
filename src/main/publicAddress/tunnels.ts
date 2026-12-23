import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { app } from 'electron'
import type { PublicAddressMode } from '@shared/publicAddress'
import { startCloudflaredQuickTunnel } from '../mcp/cloudflaredTunnel'

/**
 * GOXF #122 隧道提供方：临时（cloudflared 快速隧道）/ 固定（ngrok 账号开发域名）/ 自定义（用户自己的公网地址）。
 * 统一返回公网基地址（不带路径）和停止方法。
 */

const NGROK_START_TIMEOUT_MS = 30_000
const CUSTOM_SETTLE_MS = 1_500

export interface TunnelHandle {
  mode: PublicAddressMode
  /** 公网基地址，如 https://abc.ngrok-free.dev，末尾不带斜杠。 */
  publicBase: string
  stop(): void
  /** 隧道进程意外退出时回调（自定义模式不填命令时永不触发）。 */
  onExit(cb: () => void): void
}

export interface TunnelOptions {
  mode: PublicAddressMode
  /** 本地服务地址，如 http://127.0.0.1:43210 */
  localUrl: string
  ngrokAuthtoken?: string
  ngrokDomain?: string
  customBaseUrl?: string
  customCommand?: string
}

function procHandle(mode: PublicAddressMode, publicBase: string, proc: ChildProcess | null): TunnelHandle {
  return {
    mode,
    publicBase: publicBase.replace(/\/+$/, ''),
    stop() {
      try {
        proc?.kill()
      } catch {
        /* ignore */
      }
    },
    onExit(cb) {
      proc?.once('exit', cb)
    }
  }
}

function findBinary(base: string): string | null {
  const name = process.platform === 'win32' ? `${base}.exe` : base
  const pathDirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  const extraUnixDirs = process.platform === 'win32' ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/snap/bin']
  let userData: string | null = null
  try {
    userData = join(app.getPath('userData'), 'bin')
  } catch {
    userData = null
  }
  const roots = [
    process.resourcesPath ? join(process.resourcesPath, 'bin') : null,
    userData,
    join(process.cwd(), 'resources', 'bin'),
    ...extraUnixDirs,
    ...pathDirs
  ].filter((root): root is string => Boolean(root))
  for (const root of roots) {
    const candidate = join(root, name)
    if (existsSync(candidate)) return candidate
  }
  return null
}

export function ngrokBinary(): string | null {
  return findBinary('ngrok')
}

export type NgrokLogEvent = { url: string } | { error: string } | null

/** 解析 ngrok `--log stdout --log-format json` 的一行。只认「started tunnel」的 url 和错误码，其余忽略。 */
export function parseNgrokLogLine(line: string): NgrokLogEvent {
  const text = line.trim()
  if (!text.startsWith('{')) return null
  let rec: Record<string, unknown>
  try {
    rec = JSON.parse(text) as Record<string, unknown>
  } catch {
    return null
  }
  const url = typeof rec['url'] === 'string' ? rec['url'] : ''
  if (rec['msg'] === 'started tunnel' && /^https:\/\//.test(url)) return { url }
  const lvl = String(rec['lvl'] ?? '').toLowerCase()
  const err = typeof rec['err'] === 'string' ? rec['err'] : ''
  if ((lvl === 'eror' || lvl === 'crit' || lvl === 'error') && err && err !== '<nil>') return { error: ngrokErrorHint(err) }
  return null
}

/** 取消时结束一个还在启动的隧道进程（它的 exit 会让启动流程按失败收尾）。 */
function killOnAbort(proc: ChildProcess, signal: AbortSignal | undefined): () => void {
  if (!signal) return () => undefined
  const onAbort = (): void => {
    try {
      proc.kill()
    } catch {
      /* ignore */
    }
  }
  if (signal.aborted) onAbort()
  else signal.addEventListener('abort', onAbort, { once: true })
  return () => signal.removeEventListener('abort', onAbort)
}

/** 把常见 ngrok 错误码翻成一句人话；其余截短原样返回（authtoken 不会出现在 ngrok 的错误里）。 */
export function ngrokErrorHint(err: string): string {
  if (/ERR_NGROK_105|ERR_NGROK_107|authtoken/i.test(err)) return 'ngrok authtoken 无效，请到 ngrok 后台重新复制'
  if (/ERR_NGROK_108/.test(err)) return '这个 ngrok 账号已在别处在线（免费版同时只能一处），先关掉另一处'
  if (/ERR_NGROK_313|ERR_NGROK_320|ERR_NGROK_15013/.test(err)) return 'ngrok 域名不属于这个账号，清空域名用账号默认开发域名即可'
  if (/ERR_NGROK_334/.test(err)) return '这个 ngrok 域名已经在别处使用中'
  if (/ERR_NGROK_8012|dial|connect|timeout|i\/o/i.test(err)) return '连不上 ngrok 服务器，检查网络或代理'
  return `ngrok 启动失败：${err.slice(0, 200)}`
}

export async function startNgrokTunnel(
  opts: { localUrl: string; authtoken: string; domain?: string },
  signal?: AbortSignal
): Promise<TunnelHandle> {
  const binary = ngrokBinary()
  if (!binary) throw new Error('未找到 ngrok。请安装 ngrok（ngrok.com/download），或把 ngrok 放到 BotArk 数据目录的 bin 文件夹')
  const args = ['http', opts.localUrl, '--log', 'stdout', '--log-format', 'json']
  if (opts.domain) args.push('--url', `https://${opts.domain}`)
  // authtoken 走环境变量，不出现在进程参数里（别的程序看得到参数）。
  const proc = spawn(binary, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, NGROK_AUTHTOKEN: opts.authtoken }
  })
  const unlisten = killOnAbort(proc, signal)
  const result = await new Promise<{ url?: string; error?: string }>((resolve) => {
    let settled = false
    let buffer = ''
    const finish = (value: { url?: string; error?: string }): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      proc.stdout?.off('data', onData)
      proc.stderr?.off('data', onData)
      proc.off('exit', onExit)
      proc.off('error', onError)
      resolve(value)
    }
    const timer = setTimeout(() => finish({ error: 'ngrok 启动超时（30 秒），检查网络或代理' }), NGROK_START_TIMEOUT_MS)
    const onData = (chunk: Buffer): void => {
      buffer += chunk.toString('utf-8')
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const event = parseNgrokLogLine(line)
        if (event && 'url' in event) return finish({ url: event.url })
        if (event && 'error' in event) return finish({ error: event.error })
      }
    }
    const onExit = (): void => finish({ error: 'ngrok 进程启动后立刻退出了' })
    const onError = (): void => finish({ error: 'ngrok 无法运行' })
    proc.stdout?.on('data', onData)
    proc.stderr?.on('data', onData)
    proc.on('exit', onExit)
    proc.on('error', onError)
  })
  unlisten()
  if (!result.url || signal?.aborted) {
    try {
      proc.kill()
    } catch {
      /* ignore */
    }
    throw new Error(signal?.aborted ? 'ngrok 启动已取消' : result.error ?? 'ngrok 启动失败')
  }
  return procHandle('ngrok', result.url, proc)
}

/** 把一行命令拆成参数：空白分隔，支持单双引号；不经过 shell。 */
export function splitCommandLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quote: '"' | "'" | null = null
  let started = false
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = null
      else cur += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      started = true
      continue
    }
    if (/\s/.test(ch)) {
      if (started) out.push(cur)
      cur = ''
      started = false
      continue
    }
    cur += ch
    started = true
  }
  if (quote) throw new Error('启动命令里的引号没有配对')
  if (started) out.push(cur)
  return out
}

export async function startCustomTunnel(opts: { baseUrl: string; command?: string }, signal?: AbortSignal): Promise<TunnelHandle> {
  if (!opts.command) return procHandle('custom', opts.baseUrl, null)
  const [cmd, ...args] = splitCommandLine(opts.command)
  if (!cmd) return procHandle('custom', opts.baseUrl, null)
  const proc = spawn(cmd, args, { stdio: 'ignore', windowsHide: true })
  const unlisten = killOnAbort(proc, signal)
  const failed = await new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      proc.off('exit', onExit)
      proc.off('error', onError)
      resolve(null)
    }, CUSTOM_SETTLE_MS)
    const onExit = (code: number | null): void => {
      clearTimeout(timer)
      resolve(`启动命令退出了（退出码 ${code ?? '未知'}）`)
    }
    const onError = (err: Error): void => {
      clearTimeout(timer)
      resolve(`启动命令无法运行：${err.message}`)
    }
    proc.once('exit', onExit)
    proc.once('error', onError)
  })
  unlisten()
  if (failed || signal?.aborted) {
    try {
      proc.kill()
    } catch {
      /* ignore */
    }
    throw new Error(signal?.aborted ? '启动命令已取消' : failed ?? '启动命令失败')
  }
  return procHandle('custom', opts.baseUrl, proc)
}

/** signal：中途取消（停止调度连接器、切换方式、清除账号）时立刻结束还在启动的隧道进程。 */
export async function startTunnel(opts: TunnelOptions, signal?: AbortSignal): Promise<TunnelHandle> {
  if (opts.mode === 'ngrok') {
    if (!opts.ngrokAuthtoken) throw new Error('还没有填 ngrok authtoken')
    return startNgrokTunnel({ localUrl: opts.localUrl, authtoken: opts.ngrokAuthtoken, ...(opts.ngrokDomain ? { domain: opts.ngrokDomain } : {}) }, signal)
  }
  if (opts.mode === 'custom') {
    if (!opts.customBaseUrl) throw new Error('自定义方式需要填写公网基地址')
    return startCustomTunnel({ baseUrl: opts.customBaseUrl, ...(opts.customCommand ? { command: opts.customCommand } : {}) }, signal)
  }
  const handle = await startCloudflaredQuickTunnel(opts.localUrl, signal ? { signal } : {})
  return procHandle('temporary', handle.publicUrl, handle.proc)
}
