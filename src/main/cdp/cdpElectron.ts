/**
 * GOXF GX-021 (#85)：网页补充取数的 Electron 部分。
 *
 * - 离屏网页：show:false 的窗口，用该账号的分区（partitionForAccount），sandbox、无 node、contextIsolation，
 *   不许弹窗、不许下载、只许跳到模块的 pageHosts；静音；用完就关。不改分区会话上的 webRequest / 权限处理
 *   （那是主路在用的会话，Electron 每个事件只能挂一个处理器）。
 * - 下载：用同一分区会话 fetch，最终地址必须在 fileHosts 里，限大小。
 * - 存盘：<数据目录>/cdp-files/<16 位 hash>-<名字>，消息里登记成 cdpfile://…，渲染层经 readFile 读。
 * - 开关：默认关。打开方式（本轮没有界面）：环境变量 BOTARK_CDP_FALLBACK=1，或数据目录下
 *   cdp-settings.json 写 {"enabled": true}（可选 "perMinute": 1–5）。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain, session as electronSession, type Event as ElectronEvent, type WebContents } from 'electron'
import {
  CDP_CHANNELS, CDP_FILE_SCHEME, cdpFileKey, type CdpFetchRequest, type CdpFetchResult
} from '@shared/cdpFallback'
import { inferMediaMime } from '../mediaMime'
import { applyProxyToPartition } from '../muse/accountProxy'
import { PORTABLE_DATA_DIR } from '../goxfPortable'
import { partitionForAccount } from '../webContentsViewManager'
import { createCdpFetcher } from './cdpCore'
import { CdpRateLimiter, DEFAULT_RATE_LIMIT, isAllowedUrl } from './cdpGuard'
import { cdpLog } from './cdpLog'
import type { CdpDownloaded, CdpPage, CdpPlatformModule } from './cdpTypes'
import { harkCdpModule } from './platforms/hark'

const LOAD_TIMEOUT_MS = 30_000
const EVAL_TIMEOUT_MS = 5_000

function dataDir(): string {
  return PORTABLE_DATA_DIR || app.getPath('userData')
}

function filesDir(): string {
  return join(dataDir(), 'cdp-files')
}

interface CdpSettings {
  enabled: boolean
  perMinute: number
}

export function readCdpSettings(): CdpSettings {
  const env = (process.env.BOTARK_CDP_FALLBACK || '').trim()
  let file: Partial<CdpSettings> = {}
  try {
    const p = join(dataDir(), 'cdp-settings.json')
    if (existsSync(p)) file = JSON.parse(readFileSync(p, 'utf8')) as Partial<CdpSettings>
  } catch {
    file = {}
  }
  const perMinute = Number(file.perMinute)
  return {
    enabled: env === '1' || (env !== '0' && file.enabled === true),
    perMinute: Number.isFinite(perMinute) ? Math.min(5, Math.max(1, Math.round(perMinute))) : DEFAULT_RATE_LIMIT.perMinute
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timeout`)), ms)
    p.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
  })
}

async function openPage(accountId: string, module: CdpPlatformModule): Promise<CdpPage> {
  await applyProxyToPartition(accountId)
  const partition = partitionForAccount(accountId)
  const ses = electronSession.fromPartition(partition)
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    focusable: false,
    skipTaskbar: true,
    webPreferences: {
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webviewTag: false,
      spellcheck: false,
      devTools: false,
      backgroundThrottling: false
    }
  })
  const wc: WebContents = win.webContents
  wc.setAudioMuted(true)
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  const guard = (event: ElectronEvent, url: string) => {
    if (!isAllowedUrl(url, module.pageHosts)) event.preventDefault()
  }
  wc.on('will-navigate', guard)
  wc.on('will-redirect', guard)
  const noDownload = (event: ElectronEvent, _item: unknown, owner: WebContents) => {
    if (owner?.id === wc.id) event.preventDefault()
  }
  ses.on('will-download', noDownload)
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    ses.removeListener('will-download', noDownload)
    try { if (!win.isDestroyed()) win.destroy() } catch { /* ignore */ }
  }
  return {
    async load(url) {
      if (!isAllowedUrl(url, module.pageHosts)) throw new Error('page host not allowed')
      await withTimeout(wc.loadURL(url), LOAD_TIMEOUT_MS, 'load')
      if (!isAllowedUrl(wc.getURL(), module.pageHosts)) throw new Error('left allowed hosts (sign-in page?)')
    },
    async evaluate<T>(script: string) {
      if (wc.isDestroyed() || !isAllowedUrl(wc.getURL(), module.pageHosts)) throw new Error('page not on allowed host')
      return withTimeout(wc.executeJavaScript(script, false) as Promise<T>, EVAL_TIMEOUT_MS, 'evaluate')
    },
    close
  }
}

async function download(accountId: string, url: string, module: CdpPlatformModule, maxBytes: number): Promise<CdpDownloaded> {
  const ses = electronSession.fromPartition(partitionForAccount(accountId))
  const res = await withTimeout(ses.fetch(url, { redirect: 'follow' }), LOAD_TIMEOUT_MS, 'download')
  if (!isAllowedUrl(res.url || url, module.fileHosts)) {
    await res.body?.cancel().catch(() => undefined)
    throw new Error('redirected off allowed file hosts')
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => undefined)
    throw new Error(`HTTP ${res.status}`)
  }
  const declared = Number(res.headers.get('content-length') || 0)
  if (declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined)
    throw new Error('too large')
  }
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.byteLength > maxBytes) throw new Error('too large')
  return { bytes, mimeType: inferMediaMime({ headerMime: res.headers.get('content-type') ?? undefined, nameOrPath: new URL(res.url || url).pathname, bytes }) }
}

function safeName(name: string): string {
  const cleaned = name.replace(/[/\\:*?"<>|\u0000-\u001f]+/g, '_').replace(/\.\.+/g, '.').trim().slice(0, 100)
  return cleaned || 'file'
}

async function save(name: string, file: CdpDownloaded): Promise<string> {
  const hash = createHash('sha256').update(file.bytes).digest('hex').slice(0, 16)
  const key = `${hash}-${safeName(name)}`
  await mkdir(filesDir(), { recursive: true })
  const path = join(filesDir(), key)
  if (!existsSync(path)) await writeFile(path, file.bytes)
  return `${CDP_FILE_SCHEME}${key}`
}

let fetcher: ReturnType<typeof createCdpFetcher> | undefined

function getFetcher() {
  if (!fetcher) {
    fetcher = createCdpFetcher({
      modules: [harkCdpModule],
      enabled: () => readCdpSettings().enabled,
      limiter: new CdpRateLimiter({ ...DEFAULT_RATE_LIMIT, perMinute: readCdpSettings().perMinute }),
      openPage,
      download,
      save,
      log: cdpLog,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      now: Date.now
    })
  }
  return fetcher
}

export function registerCdpIpc(): void {
  ipcMain.handle(CDP_CHANNELS.fetchFiles, async (_e, req: CdpFetchRequest): Promise<CdpFetchResult> => {
    try {
      return await getFetcher().fetchFiles(req)
    } catch {
      return { status: 'failed', media: [] }
    }
  })
  ipcMain.handle(CDP_CHANNELS.readFile, async (_e, path: string) => {
    try {
      const key = typeof path === 'string' ? cdpFileKey(path) : undefined
      if (!key) return null
      const full = join(filesDir(), key)
      if ((await stat(full)).size > 50 * 1024 * 1024) return null
      const buf = await readFile(full)
      const name = key.slice(17)
      return { dataBase64: buf.toString('base64'), mimeType: inferMediaMime({ nameOrPath: name, bytes: buf }), name }
    } catch {
      return null
    }
  })
}
