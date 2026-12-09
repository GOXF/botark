/**
 * GOXF GX-021 (#85) 网页补充取数（CDP）：共用的类型、通道和「该有文件却没拿到」的判定。
 *
 * 只做补充：接口已经给了文件就什么都不做；网页里找不到就安静失败，主路照旧。
 * 规则见 docs/plans/feat-cdp-web-fallback.md。
 */

export const CDP_CHANNELS = {
  fetchFiles: 'goxf:cdp:fetch-files',
  readFile: 'goxf:cdp:read-file'
} as const

/** 下载到本地的文件在消息 media 里的路径前缀：cdpfile://<16 位 hash>-<文件名>。 */
export const CDP_FILE_SCHEME = 'cdpfile://'

/** 有网页样板模块的平台（第一步只有 Hark）。 */
export const CDP_PLATFORMS: readonly string[] = ['hark']

export interface CdpFetchRequest {
  platform: string
  accountId: string
  /** 平台会话 id（Hark = 会话 / 项目 id），用来拼网页地址。 */
  sessionId?: string
  messageId: string
  /** 回复正文，用来判定和按文件名挑链接。 */
  text: string
  /** 接口已经给了几个文件（> 0 时不取）。 */
  mediaCount: number
}

export interface CdpMediaPart {
  kind: 'image' | 'file'
  path: string
  name: string
  mimeType: string
}

export type CdpFetchStatus =
  | 'ok'
  | 'empty'
  | 'disabled'
  | 'unsupported'
  | 'not-needed'
  | 'duplicate'
  | 'rate-limited'
  | 'backoff'
  | 'busy'
  | 'failed'

export interface CdpFetchResult {
  status: CdpFetchStatus
  media: CdpMediaPart[]
}

export interface CdpBridge {
  fetchFiles(req: CdpFetchRequest): Promise<CdpFetchResult>
  readFile(path: string): Promise<{ dataBase64: string; mimeType: string; name: string } | null>
}

const FILE_EXT = 'html?|pdf|docx?|xlsx?|csv|pptx?|png|jpe?g|webp|gif|svg|zip|md|txt|json|mp4|mp3|wav'
/** 带扩展名的文件名：report.pdf、落地页.html（文件名里允许中文）。 */
const FILE_NAME = new RegExp(`(?:^|[\\s\`'"“「（(/:：])[\\w\\u4e00-\\u9fff.-]{1,80}\\.(?:${FILE_EXT})(?=$|[\\s\`'"”」）),.，。;；:：!?！？])`, 'i')
/** 平台工作区路径：/workspace/…、sandbox:/mnt/data/…。 */
const WORKSPACE_PATH = /(?:\/workspace\/|sandbox:\/|\/mnt\/data\/)\S+/i
/** 交付用语：说明文件是这条回复的产出，而不是在讨论某个文件。 */
const DELIVERY_WORDS = /已生成|生成了|做好了|已做好|已创建|创建了|已保存|保存(?:到|为|在)|已导出|导出(?:为|了)|附件|下载|请查收|见附|attached|attachment|download|generated|created|saved|exported|here(?:'s| is| are) (?:the|your)/i

/** 去掉代码块：代码里出现的文件名不算交付。 */
function stripCode(text: string): string {
  return text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, (m) => (FILE_NAME.test(m) ? m.replace(/`/g, ' ') : ' '))
}

/**
 * 回复「该有文件」吗。要同时满足：
 * 1. 提到文件：带常见扩展名的文件名，或平台工作区路径；
 * 2. 说是交付：交付用语（已生成 / 附件 / 下载 / saved …），或直接给了工作区路径。
 * 代码块里的文件名不算。只看文字；接口有没有给文件由调用方另判（mediaCount）。
 */
export function replyExpectsFile(text: string): boolean {
  if (!text || text.length > 20_000) return false
  const plain = stripCode(text)
  const hasPath = WORKSPACE_PATH.test(plain)
  const hasName = FILE_NAME.test(plain)
  if (!hasPath && !hasName) return false
  return hasPath || DELIVERY_WORDS.test(plain)
}

/** 回复正文里提到的文件名（小写，去重），用来在网页链接里优先挑对的那个。 */
export function mentionedFileNames(text: string): string[] {
  const re = new RegExp(`[\\w\\u4e00-\\u9fff.-]{1,80}\\.(?:${FILE_EXT})\\b`, 'gi')
  const out = new Set<string>()
  for (const m of text.matchAll(re)) out.add(m[0].toLowerCase())
  return [...out]
}

/** 只看结构不读盘：cdpfile:// 后面必须是 16 位 hex + '-' + 不含路径分隔的名字。 */
export function cdpFileKey(path: string): string | undefined {
  if (!path.startsWith(CDP_FILE_SCHEME)) return undefined
  const key = path.slice(CDP_FILE_SCHEME.length)
  return /^[a-f0-9]{16}-[^/\\:*?"<>|\u0000-\u001f]{1,120}$/.test(key) && !key.includes('..') ? key : undefined
}

export function isCdpFilePath(path: string | undefined): boolean {
  return Boolean(path && cdpFileKey(path))
}
