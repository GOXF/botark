import { AdapterError } from '@adapters/types'
import { looksLikeAbort } from './unaskedStop'

/**
 * GOXF: what a failed group turn knows about its message.
 * - received: the platform took it (only the reply is missing)
 * - not-sent: it never left BotArk (not connected, no such account, unsupported)
 * - uncertain: it went out but the platform never confirmed (timed out, connection
 *   dropped, cut off on the platform's side). It may have arrived, so a retry can
 *   reach the member twice. Idea from Agent HUD's "uncertain" receipts (Apache-2.0).
 */
export type RoomDeliveryKind = 'received' | 'not-sent' | 'uncertain'

const NEVER_SENT: ReadonlySet<string> = new Set(['not-connected', 'unknown-account', 'unsupported'])
const LOST_WORDS = /time(?:d)?\s*out|timeout|超时|network|网络|ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket hang up|fetch failed|disconnect|断开|连接已关闭/iu

/** A turn's error once the message was handed to the adapter, before the platform said it took it. */
export function failedSendKind(error: unknown): Exclude<RoomDeliveryKind, 'received'> {
  if (error instanceof AdapterError) {
    if (NEVER_SENT.has(error.code)) return 'not-sent'
    if (error.code === 'timeout' || error.code === 'network') return 'uncertain'
  }
  if (looksLikeAbort(error)) return 'uncertain'
  const text = error instanceof Error ? error.message : String(error ?? '')
  return LOST_WORDS.test(text) ? 'uncertain' : 'not-sent'
}

/** The tail of the group notice for an uncertain turn: 「<name> 本轮可能已送达，未确认。」 */
export const UNCERTAIN_NOTICE = '本轮可能已送达，未确认。'

/** The line posted in the group when a member did not answer. */
export function roomFailureNotice(name: string, kind: RoomDeliveryKind | boolean): string {
  const k = typeof kind === 'boolean' ? (kind ? 'received' : 'not-sent') : kind
  if (k === 'received') return `${name} 已收到消息，本轮还没有回复。`
  if (k === 'uncertain') return `${name} ${UNCERTAIN_NOTICE}`
  return `${name} 本轮未送达。`
}

/** A stored failure's kind; failures saved before this field read from `delivered`. */
export function failureKind(f: { delivered?: boolean; uncertain?: boolean; error: string }, noReplyError: string): RoomDeliveryKind {
  if (f.delivered ?? (f.error === noReplyError || /送达|已收到/.test(f.error))) return 'received'
  return f.uncertain ? 'uncertain' : 'not-sent'
}
