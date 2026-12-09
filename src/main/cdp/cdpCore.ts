/**
 * GOXF GX-021 (#85)：网页补充取数的主流程（不碰 Electron，依赖都注入，单测用假页面）。
 *
 * 只做补充：任何一步失败都返回一个状态、写一行 cdp.log，从不抛错，主路不受影响。
 */
import {
  replyExpectsFile, type CdpFetchRequest, type CdpFetchResult, type CdpFetchStatus, type CdpMediaPart
} from '@shared/cdpFallback'
import { CdpRateLimiter, isAllowedUrl } from './cdpGuard'
import type { CdpDownloaded, CdpPage, CdpPlatformModule, CdpScanResult } from './cdpTypes'

export interface CdpCoreDeps {
  modules: readonly CdpPlatformModule[]
  enabled(): boolean
  limiter: CdpRateLimiter
  /** 打开该账号分区的离屏网页（只放行 pageHosts）。 */
  openPage(accountId: string, module: CdpPlatformModule): Promise<CdpPage>
  /** 用该账号的会话下载一个文件；最终地址也要在 fileHosts 里（实现里检查跳转）。 */
  download(accountId: string, url: string, module: CdpPlatformModule, maxBytes: number): Promise<CdpDownloaded>
  /** 存到本地，返回 cdpfile:// 路径。 */
  save(name: string, file: CdpDownloaded): Promise<string>
  log(line: string): void
  sleep(ms: number): Promise<void>
  now(): number
}

export interface CdpCoreOptions {
  /** 等页面出现回复区的最长时间。 */
  readyTimeoutMs: number
  pollMs: number
  maxFiles: number
  maxBytes: number
  /** 排队上限：同一时间只开一个离屏网页，多的直接跳过。 */
  maxQueue: number
}

export const DEFAULT_CORE_OPTIONS: CdpCoreOptions = {
  readyTimeoutMs: 20_000,
  pollMs: 1_000,
  maxFiles: 5,
  maxBytes: 25 * 1024 * 1024,
  maxQueue: 4
}

const SEEN_LIMIT = 500

function safeErr(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  // 日志里不留地址的查询串（可能带签名）。
  return msg.replace(/\?[^\s'"]*/g, '?…').slice(0, 200)
}

function hostOf(url: string): string {
  try { return new URL(url).host } catch { return '?' }
}

export function createCdpFetcher(deps: CdpCoreDeps, opts: CdpCoreOptions = DEFAULT_CORE_OPTIONS) {
  const seen = new Set<string>()
  let chain: Promise<unknown> = Promise.resolve()
  let queued = 0

  const result = (status: CdpFetchStatus, media: CdpMediaPart[] = []): CdpFetchResult => ({ status, media })

  async function scan(page: CdpPage, module: CdpPlatformModule, req: CdpFetchRequest): Promise<CdpScanResult | undefined> {
    const deadline = deps.now() + opts.readyTimeoutMs
    const script = module.scanScript(req)
    let last: CdpScanResult | undefined
    while (deps.now() <= deadline) {
      const got = await page.evaluate<CdpScanResult>(script).catch(() => undefined)
      if (got && typeof got === 'object' && Array.isArray(got.links)) {
        last = got
        if (got.ready) return got
      }
      await deps.sleep(opts.pollMs)
    }
    return last?.ready ? last : undefined
  }

  async function run(req: CdpFetchRequest, module: CdpPlatformModule): Promise<CdpFetchResult> {
    const tag = `${module.platform} ${module.selectorsVersion} msg=${req.messageId.slice(0, 24)}`
    const url = module.pageUrl(req)
    if (!url || !isAllowedUrl(url, module.pageHosts)) {
      deps.log(`${tag} skip: no allowed page url`)
      return result('failed')
    }
    let page: CdpPage | undefined
    try {
      page = await deps.openPage(req.accountId, module)
      await page.load(url)
      const found = await scan(page, module, req)
      if (!found) {
        deps.limiter.fail(req.accountId)
        deps.log(`${tag} fail: selectors not ready (page changed or not signed in)`)
        return result('failed')
      }
      const picks = module.pick(found, req)
        .filter((c) => isAllowedUrl(c.url, module.fileHosts))
        .slice(0, opts.maxFiles)
      if (!picks.length) {
        deps.limiter.succeed(req.accountId)
        deps.log(`${tag} empty: replies=${found.replies ?? '?'} links=${found.links.length}`)
        return result('empty')
      }
      const media: CdpMediaPart[] = []
      for (const pick of picks) {
        try {
          const file = await deps.download(req.accountId, pick.url, module, opts.maxBytes)
          const path = await deps.save(pick.name, file)
          media.push({ kind: pick.kind === 'image' || file.mimeType.startsWith('image/') ? 'image' : 'file', path, name: pick.name, mimeType: file.mimeType })
        } catch (err) {
          deps.log(`${tag} download fail host=${hostOf(pick.url)}: ${safeErr(err)}`)
        }
      }
      if (!media.length) {
        deps.limiter.fail(req.accountId)
        return result('failed')
      }
      deps.limiter.succeed(req.accountId)
      deps.log(`${tag} ok: ${media.length} file(s)`)
      return result('ok', media)
    } catch (err) {
      const wait = deps.limiter.fail(req.accountId)
      deps.log(`${tag} fail: ${safeErr(err)}; backoff ${Math.round(wait / 1000)}s`)
      return result('failed')
    } finally {
      try { page?.close() } catch { /* ignore */ }
    }
  }

  /** 永不抛错。 */
  async function fetchFiles(req: CdpFetchRequest): Promise<CdpFetchResult> {
    try {
      if (!deps.enabled()) return result('disabled')
      const module = deps.modules.find((m) => m.platform === req?.platform)
      if (!module) return result('unsupported')
      if (!req.accountId || !req.messageId) return result('failed')
      if (req.mediaCount > 0 || !replyExpectsFile(req.text ?? '')) return result('not-needed')
      const key = `${req.accountId}\u0000${req.messageId}`
      if (seen.has(key)) return result('duplicate')
      if (queued >= opts.maxQueue) {
        deps.log(`${module.platform} skip: queue full`)
        return result('busy')
      }
      const gate = deps.limiter.take(req.accountId)
      if (!gate.ok) {
        deps.log(`${module.platform} skip: ${gate.reason} ${Math.ceil(gate.retryInMs / 1000)}s`)
        return result(gate.reason)
      }
      seen.add(key)
      if (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value!)
      queued += 1
      const job = chain.then(() => run(req, module))
      chain = job.catch(() => undefined)
      try {
        return await job
      } finally {
        queued -= 1
      }
    } catch (err) {
      try { deps.log(`fetch fail: ${safeErr(err)}`) } catch { /* ignore */ }
      return result('failed')
    }
  }

  return { fetchFiles }
}
