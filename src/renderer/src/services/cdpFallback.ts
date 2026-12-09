/**
 * GOXF GX-021 (#85) 网页补充取数的触发端（渲染层）。
 *
 * 一条 Bot 回复「该有文件」（replyExpectsFile）而接口一个文件都没给时，等接口补发一会儿（SETTLE_MS），
 * 仍然没有就请主进程去网页里找；找到的文件登记进这条消息的 media。主进程默认关，关着时直接返回 disabled。
 * 永不抛错，不阻塞收消息。
 */
import { CDP_PLATFORMS, replyExpectsFile, type CdpMediaPart } from '@shared/cdpFallback'
import { getBridge } from '@/lib/bridge'

/** 接口可能稍后补发文件（Hark 的 artifacts 会晚到），先等一会儿再看。 */
export const SETTLE_MS = 20_000
/** 只补新回复：翻历史出来的旧消息不去网页里找。 */
export const FRESH_MS = 10 * 60_000

export interface CdpCandidateReply {
  platform: string
  accountId: string
  sessionId?: string
  messageId: string
  text: string
  mediaCount: number
  createdAt: number
}

const asked = new Set<string>()

/** 纯判定（单测）：值得去网页里找吗。 */
export function shouldAskCdp(reply: CdpCandidateReply, now = Date.now()): boolean {
  return CDP_PLATFORMS.includes(reply.platform) && reply.mediaCount === 0 && Boolean(reply.sessionId) &&
    now - reply.createdAt < FRESH_MS && replyExpectsFile(reply.text)
}

/**
 * @param stillMissing 等完之后再看一次：这条消息还在、还是没有文件，才去取（返回最新正文）。
 * @param apply 把取到的文件登记进消息。
 */
export function considerCdpFallback(
  reply: CdpCandidateReply,
  stillMissing: () => { text: string } | undefined,
  apply: (media: CdpMediaPart[]) => void
): void {
  try {
    const bridge = getBridge()?.goxfCdp
    if (!bridge || !shouldAskCdp(reply)) return
    const key = `${reply.accountId}\u0000${reply.messageId}`
    if (asked.has(key)) return
    asked.add(key)
    if (asked.size > 500) asked.delete(asked.values().next().value!)
    setTimeout(() => {
      const current = stillMissing()
      if (!current) return
      void bridge.fetchFiles({
        platform: reply.platform, accountId: reply.accountId, sessionId: reply.sessionId,
        messageId: reply.messageId, text: current.text || reply.text, mediaCount: 0
      }).then((res) => {
        if (res?.status === 'ok' && res.media.length) apply(res.media)
      }).catch(() => undefined)
    }, SETTLE_MS)
  } catch {
    // never affects receiving messages
  }
}
