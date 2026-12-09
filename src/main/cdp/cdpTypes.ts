/**
 * GOXF GX-021 (#85)：每个平台一个小模块，选择器集中在模块里并带版本号。
 */
import type { CdpFetchRequest } from '@shared/cdpFallback'

/** 页面脚本读出的原始候选（只读：querySelectorAll + 读属性，不点击、不输入、不滚动）。 */
export interface CdpRawLink {
  href: string
  text?: string
  download?: string
  kind: 'file' | 'image'
}

/** 页面脚本的返回：ready=false 表示页面还没出现回复区（继续等或判选择器失效）。 */
export interface CdpScanResult {
  ready: boolean
  /** 找到的回复条数（日志用）。 */
  replies?: number
  links: CdpRawLink[]
}

export interface CdpCandidate {
  url: string
  name: string
  kind: 'file' | 'image'
}

export interface CdpPlatformModule {
  platform: string
  /** 选择器版本：网页改版后改选择器就升版本，cdp.log 每行都带，方便对上。 */
  selectorsVersion: string
  /** 离屏网页只许打开 / 跳到这些主机（见 isAllowedUrl）。 */
  pageHosts: readonly string[]
  /** 文件只许从这些主机下载。 */
  fileHosts: readonly string[]
  /** 这条回复对应的网页地址；拼不出来返回 undefined（安静跳过）。 */
  pageUrl(req: CdpFetchRequest): string | undefined
  /** 在页面里执行的只读脚本源码，返回 CdpScanResult。 */
  scanScript(req: CdpFetchRequest): string
  /** 从候选里挑要下载的（按回复里提到的文件名优先、去重、限量）。 */
  pick(scan: CdpScanResult, req: CdpFetchRequest): CdpCandidate[]
}

/** 离屏网页（Electron 实现见 cdpElectron.ts；单测用假的）。 */
export interface CdpPage {
  load(url: string): Promise<void>
  evaluate<T>(script: string): Promise<T>
  close(): void
}

export interface CdpDownloaded {
  bytes: Uint8Array
  mimeType: string
}
