/**
 * GOXF #66 成员区「最近一次失败」：从群消息里取每位成员最近一次失败（failureKind.ts 的七类），
 * 该成员之后有一条成功回复就自动清掉。不另存状态，消息就是唯一来源。
 *
 * 对外只用白名单文字（FAILURE_LABEL / failureAdvice）；平台原文只放进「详情」。
 */
import type { RoomMessage } from './model'
import { FAILURE_LABEL, type FailureKind } from './failureKind'

export interface MemberFailure {
  kind: FailureKind
  /** 失败挂在哪条消息上（重试时让该成员重新回答这一条）。 */
  messageId: string
  delivered: boolean
  /** 平台 / 应用原文，只在「详情」里给人看。 */
  error: string
}

/**
 * botId → 该成员最近一次、还没被成功回复清掉的失败。
 * 旧消息里的失败没有 kind（#66 之前），不猜，跳过。
 */
export function latestMemberFailures(messages: ReadonlyArray<RoomMessage>): Record<string, MemberFailure> {
  const index = new Map(messages.map((m, i) => [m.id, i]))
  const found: Record<string, MemberFailure & { at: number }> = {}
  messages.forEach((message, i) => {
    for (const f of message.failures ?? []) {
      if (!f.kind) continue
      // 失败发生在它的「本轮…」提示那一刻；没有提示就按所挂消息的位置。
      const at = (f.noticeId ? index.get(f.noticeId) : undefined) ?? i
      const prev = found[f.botId]
      if (prev && prev.at > at) continue
      found[f.botId] = { kind: f.kind, messageId: message.id, delivered: Boolean(f.delivered), error: f.error, at }
    }
  })
  const result: Record<string, MemberFailure> = {}
  for (const [botId, { at, ...failure }] of Object.entries(found)) {
    const repliedAfter = messages.slice(at + 1).some((m) => m.authorBotId === botId && !m.notice)
    if (!repliedAfter) result[botId] = failure
  }
  return result
}

/** 成员卡片上的处理按钮：登录过期 → 重新登录，临时出错 → 重试；其余没有现成入口，不放按钮。 */
export type FailureAction = 'login' | 'retry'

export function failureAction(kind: FailureKind): FailureAction | undefined {
  if (kind === 'auth') return 'login'
  if (kind === 'transient') return 'retry'
  return undefined
}

/** 胶囊颜色：额度 / 限流 attention，登录过期 / 账号受限 error，其余中性。 */
export type FailureTone = 'warn' | 'bad' | 'neutral'

export function failureTone(kind: FailureKind): FailureTone {
  if (kind === 'quota' || kind === 'rate-limit') return 'warn'
  if (kind === 'auth' || kind === 'restricted') return 'bad'
  return 'neutral'
}

/** 气泡下失败行的文字（白名单）；应用自己的失败和 kind 缺省的旧记录不带类型，原因看「详情」。 */
export function deliveryFailureText(f: { kind?: FailureKind; delivered: boolean; noReply?: boolean }): string {
  const label = f.kind && f.kind !== 'app' ? FAILURE_LABEL[f.kind] : undefined
  if (f.delivered) return f.noReply || !label ? '已送达，但没有收到回复' : `已送达，但没有回复（${label}）`
  return label ? `未送达：${label}` : '未送达'
}

/** 群里「本轮…」提示行：有平台类型时写成「@X 类型，还没收到回复。」，否则保持原文。 */
export function failureNoticeText(name: string, kind: FailureKind | undefined, delivered: boolean): string | undefined {
  if (!kind || kind === 'app' || kind === 'unknown') return undefined
  return delivered ? `@${name} ${FAILURE_LABEL[kind]}，已收到消息，还没有回复。` : `@${name} ${FAILURE_LABEL[kind]}，还没收到回复。`
}
