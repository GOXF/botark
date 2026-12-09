/**
 * GOXF GX-021 (#85) 样板平台：Hark 网页（app.hark.com）。
 *
 * 选择器全部集中在 HARK_CDP_SELECTORS，改版时只改这里并升 version。
 * ⚠ 2026-12-09 版选择器和会话地址都是按常见写法起的草稿，没有对着真网页核对过
 *   （本轮规定不碰真站点）；真机用测试账号核对后再改成实测值。对不上时只会安静失败（cdp.log 记
 *   「selectors not ready」），不影响主路。
 */
import { mentionedFileNames, type CdpFetchRequest } from '@shared/cdpFallback'
import type { CdpCandidate, CdpPlatformModule, CdpScanResult } from '../cdpTypes'

export const HARK_CDP_SELECTORS = {
  version: 'hark-web/2026-12-09.1-draft',
  /** 会话网页地址（草稿，待真机核对）。 */
  conversationPath: '/chat/{id}',
  /** 一条 Bot 回复的容器。 */
  reply: [
    '[data-message-author-role="assistant"]',
    '[data-role="assistant"]',
    '[data-testid="assistant-message"]',
    '[data-testid*="assistant-message"]'
  ],
  /** 回复里的文件链接。 */
  fileLink: ['a[download]', 'a[href*="/files/"]', 'a[href*="/download"]', 'a[href*="/artifacts/"]'],
  /** 回复里的图片（排除头像这类小图）。 */
  image: ['img[src^="https://"]'],
  minImagePx: 64
} as const

const PAGE_HOSTS = ['app.hark.com'] as const
/**
 * 文件下载主机：hark.com 及子域，加上常见对象存储 / CDN（用户 2026-12-09 同意放行 S3/CDN）。
 * 仍只用 https、只取页面里读到的链接；页面导航仍只限 PAGE_HOSTS。
 */
const FILE_HOSTS = [
  'app.hark.com',
  'assets.hark.com',
  '.hark.com',
  '.amazonaws.com',
  '.cloudfront.net',
  'storage.googleapis.com',
  '.googleusercontent.com',
  '.r2.cloudflarestorage.com',
  '.r2.dev',
  '.blob.core.windows.net',
] as const

/** 比对时去掉的字符：空白、markdown 符号、常见标点（中英）。 */
const PROBE_STRIP = /[\s`*_#>[\]()!|~\-:：,，.。;；、"'“”「」（）]/g

/** 在页面里跑的只读脚本：只 querySelectorAll 和读属性。 */
export function harkScanScript(probe: string): string {
  const cfg = JSON.stringify({
    reply: HARK_CDP_SELECTORS.reply.join(','),
    fileLink: HARK_CDP_SELECTORS.fileLink.join(','),
    image: HARK_CDP_SELECTORS.image.join(','),
    minImagePx: HARK_CDP_SELECTORS.minImagePx,
    probe
  })
  return `(() => {
  const cfg = ${cfg};
  const PROBE_STRIP = ${PROBE_STRIP.toString()};
  const replies = Array.from(document.querySelectorAll(cfg.reply));
  if (!replies.length) return { ready: false, replies: 0, links: [] };
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const key = (s) => (s || '').replace(PROBE_STRIP, '');
  const probe = cfg.probe;
  let target = replies[replies.length - 1];
  if (probe) {
    for (let i = replies.length - 1; i >= 0; i--) {
      if (key(replies[i].textContent).includes(probe)) { target = replies[i]; break; }
    }
  }
  const links = [];
  for (const a of Array.from(target.querySelectorAll(cfg.fileLink))) {
    links.push({ href: a.href || '', text: norm(a.textContent).slice(0, 160), download: a.getAttribute('download') || '', kind: 'file' });
  }
  for (const img of Array.from(target.querySelectorAll(cfg.image))) {
    if ((img.naturalWidth || img.width || 0) < cfg.minImagePx) continue;
    links.push({ href: img.currentSrc || img.src || '', text: norm(img.getAttribute('alt')).slice(0, 160), download: '', kind: 'image' });
  }
  return { ready: true, replies: replies.length, links };
})()`
}

/** 回复正文开头一段（去掉空白、markdown 符号和标点），用来在网页上认出是哪条回复；页面文字按同样规则处理再比。 */
export function replyProbe(text: string): string {
  return text.replace(PROBE_STRIP, '').slice(0, 30)
}

function nameFor(href: string, text?: string, download?: string): string {
  const fromUrl = (() => {
    try {
      const last = decodeURIComponent(new URL(href).pathname.split('/').pop() || '')
      return /\.[a-z0-9]{1,8}$/i.test(last) ? last : ''
    } catch {
      return ''
    }
  })()
  const looksLikeName = (s?: string) => (s && /\.[a-z0-9]{1,8}$/i.test(s.trim()) ? s.trim() : '')
  return (looksLikeName(download) || looksLikeName(text) || fromUrl || download?.trim() || 'hark-file').slice(0, 120)
}

export function pickHarkFiles(scan: CdpScanResult, req: CdpFetchRequest): CdpCandidate[] {
  const wanted = mentionedFileNames(req.text)
  const seen = new Set<string>()
  const out: Array<CdpCandidate & { score: number }> = []
  for (const link of scan.links) {
    if (!/^https:\/\//i.test(link.href)) continue
    if (seen.has(link.href)) continue
    seen.add(link.href)
    const name = nameFor(link.href, link.text, link.download)
    const score = wanted.includes(name.toLowerCase()) ? 2 : link.kind === 'file' ? 1 : 0
    out.push({ url: link.href, name, kind: link.kind, score })
  }
  // 提到了文件名但网页上一个都对不上：只拿明确的文件链接，不顺手拿图片。
  const filtered = wanted.length && !out.some((c) => c.score === 2) ? out.filter((c) => c.kind === 'file') : out
  return filtered.sort((a, b) => b.score - a.score).map(({ score: _s, ...c }) => c)
}

export const harkCdpModule: CdpPlatformModule = {
  platform: 'hark',
  selectorsVersion: HARK_CDP_SELECTORS.version,
  pageHosts: PAGE_HOSTS,
  fileHosts: FILE_HOSTS,
  pageUrl(req) {
    const id = req.sessionId?.trim()
    if (!id || !/^[\w-]{4,128}$/.test(id)) return undefined
    return `https://app.hark.com${HARK_CDP_SELECTORS.conversationPath.replace('{id}', encodeURIComponent(id))}`
  },
  scanScript(req) {
    return harkScanScript(replyProbe(req.text))
  },
  pick: pickHarkFiles
}
