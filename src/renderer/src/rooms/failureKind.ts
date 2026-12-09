/**
 * GOXF 失败分类（#66）：一轮没答上时，是额度、限流、登录过期、账号受限、临时错误，还是本应用自己的原因。
 *
 * - 本应用自己产生的失败（没收到回复、成员忙、轮数上限、已停止…）由调用方带 `source: 'app'` 或用
 *   AdapterError 的 code 判定，不拿文字去猜，免得「已达 8 轮上限」被当成「额度不足」。
 * - 只有平台返回的文字才走正则。
 * - `retryable`：只有临时错误 / 限流、且对方还没产出任何内容时才可重试（已有输出就不重发）。
 *
 * 思路参考 xxhhwtxx/muse- 的四类失败，和 w01fb0ss/pibot（Apache-2.0）的 classifyRemoteError /
 * transientRequestError；代码为自写。不做多账号切换。
 */
import { AdapterError } from '@adapters/types'

export type FailureKind = 'quota' | 'rate-limit' | 'auth' | 'restricted' | 'transient' | 'app' | 'unknown'
export type FailureSource = 'app' | 'platform'

const RATE = /\b429\b|too many requests|rate.?limit(?:ed)?|slow down|请求(?:过于|太)?频繁|操作(?:过于|太)频繁|请稍后(?:再)?试|稍后再试/iu
const AUTH = /\b401\b|unauthori[sz]ed|session (?:has )?expired|not logged in|log ?in (?:again|required)|sign ?in (?:again|required)|please (?:log|sign) ?in|登录(?:已)?(?:过期|失效|超时)|未登录|请(?:重新)?登录|重新登录|身份(?:验证)?(?:已)?(?:过期|失效)/iu
const RESTRICTED = /\b403\b|forbidden|account (?:is )?(?:suspended|restricted|banned|disabled|locked)|not available in your (?:region|country)|unsupported (?:region|country)|账号(?:已)?(?:被)?(?:封|封禁|限制|冻结|停用|受限)|账户(?:已)?(?:被)?(?:封|限制|冻结|停用|受限)|(?:地区|国家)不(?:可用|支持)|风控|访问被拒绝/iu
const QUOTA = /额度|配额|用量(?:已)?(?:用完|耗尽|不足|达到)|次数(?:已)?用完|余额不足|(?:今日|今天|本周|本月|每日|每周)[^，。,.\n]{0,8}?上限|(?:次数|条数|对话数|消息数)(?:已)?(?:达到?|用完)?上限|quota|usage limit|out of (?:messages|tokens|credits)|(?:insufficient|no (?:more )?) credits?|credits? (?:exhausted|used up)|(?:message|usage|daily|weekly) limit (?:reached|exceeded)|reached your (?:usage |message |daily |weekly )?limit|upgrade (?:your plan|to continue)/iu
const TRANSIENT = /\b5\d\d\b|timed? ?out|timeout|network|ECONN|ENOTFOUND|ETIMEDOUT|socket hang up|fetch failed|failed to fetch|bad gateway|service unavailable|internal server error|overloaded|超时|网络|连接(?:已)?(?:断开|失败|中断)|服务(?:暂时)?不可用|服务器(?:错误|繁忙)|页面加载失败|加载失败/iu

/** 分类一条平台报错文字（source = 'app' 时直接是 app）。 */
export function classifyFailure(detail: string, source: FailureSource = 'platform'): FailureKind {
  if (source === 'app') return 'app'
  const text = detail.trim()
  if (!text) return 'unknown'
  // 顺序：登录、受限比额度更具体；限流先于额度（429 常带 limit 字样）。
  if (AUTH.test(text)) return 'auth'
  if (RESTRICTED.test(text)) return 'restricted'
  if (RATE.test(text)) return 'rate-limit'
  if (QUOTA.test(text)) return 'quota'
  if (TRANSIENT.test(text)) return 'transient'
  return 'unknown'
}

/** 从抛出的错误判定：AdapterError 按 code；network 里带平台原话的，先看原话是不是额度、限流、登录、受限。 */
export function failureKindOf(error: unknown): FailureKind {
  if (error instanceof AdapterError) {
    switch (error.code) {
      case 'timeout': return 'transient'
      case 'network': {
        // 不少适配器把平台原话包在 network 错误里抛（Cue、Antigravity…），额度/限流/登录/受限要从原话认出来，
        // 否则会被当成临时错误自动重发（2026-12-06 假平台 coordinator-quota-backup 发现）。
        const said = classifyFailure(error.message)
        return said === 'quota' || said === 'rate-limit' || said === 'auth' || said === 'restricted' ? said : 'transient'
      }
      case 'not-connected': return 'auth'
      case 'unknown-account':
      case 'unsupported':
      case 'no-reply': return 'app'
    }
  }
  return classifyFailure(error instanceof Error ? error.message : String(error))
}

/** 只有临时错误 / 限流，且对方还没产出内容时，才可以自动重发。 */
export function retryable(kind: FailureKind, hadOutput: boolean): boolean {
  return !hadOutput && (kind === 'transient' || kind === 'rate-limit')
}

/** 群里显示的短句（固定文字，不贴平台原文）。 */
export const FAILURE_LABEL: Record<FailureKind, string> = {
  quota: '额度不足',
  'rate-limit': '被限流',
  auth: '登录过期',
  restricted: '账号受限',
  transient: '网络或平台临时出错',
  app: '没有答上',
  unknown: '报错'
}

/** 给用户的处理建议；没有就是 undefined。 */
export function failureAdvice(kind: FailureKind): string | undefined {
  switch (kind) {
    case 'auth': return '打开这个账号重新登录后再发'
    case 'rate-limit': return '稍等一会儿再试'
    case 'quota': return '等额度恢复，或换一位成员'
    case 'restricted': return '在平台网页上查看账号状态'
    case 'transient': return '可以再发一次'
    default: return undefined
  }
}
