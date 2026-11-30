import { create } from 'zustand'
import type { AdapterEvent, PlatformAdapter } from '@adapters/types'
import { getBridge } from '@/lib/bridge'
import { stripFinalPrefix } from './model'

/**
 * GOXF: what the member answering in a group chat is doing right now, like its
 * own chat shows it: the reply written so far and Hark's / the platform's live line.
 */
export interface RoomLive {
  /** Reply text received so far (several messages joined). */
  text?: string
  /** Live status line ("正在检查代码仓库。"). */
  line?: string
  /** Emoji the platform sent with the live line. */
  emoji?: string
}

export const useRoomLive = create<{ live: Record<string, RoomLive | undefined> }>(() => ({ live: {} }))

function patch(roomId: string, p: RoomLive): void {
  useRoomLive.setState((s) => {
    const prev = s.live[roomId] ?? {}
    const next = { ...prev, ...p }
    if (next.text === prev.text && next.line === prev.line && next.emoji === prev.emoji) return s
    return { live: { ...s.live, [roomId]: next } }
  })
}

export function clearRoomLive(roomId: string): void {
  useRoomLive.setState((s) => (s.live[roomId] ? { live: { ...s.live, [roomId]: undefined } } : s))
}

/** Joins reply parts by message id; a part only grows (reconnects can resend shorter snapshots). */
export function mergePart(parts: Map<string, string>, id: string, text: string): string {
  const prev = parts.get(id) ?? ''
  if (text.trim() && text.length >= prev.length) parts.set(id, text)
  return [...parts.values()].filter((t) => t.trim()).join('\n\n')
}

/**
 * Follows one room turn: `conversationId` is the turn's own id, `sessionId()`
 * the member's session once known. Activity events carry only a session, so
 * one without a session (or before ours is known) counts for this account.
 */
export function trackRoomTurn(
  roomId: string,
  adapter: Pick<PlatformAdapter, 'subscribe'>,
  accountId: string,
  conversationId: string,
  sessionId: () => string | undefined
): () => void {
  if (typeof adapter.subscribe !== 'function') return () => {}
  const parts = new Map<string, string>()
  clearRoomLive(roomId)
  return adapter.subscribe((event: AdapterEvent) => {
    if (event.type === 'message_delta' || event.type === 'message') {
      const m = event.type === 'message' ? event.message : event
      if (m.conversationId !== conversationId || m.accountId !== accountId) return
      const id = event.type === 'message' ? event.message.id : event.messageId
      patch(roomId, { text: mergePart(parts, id, m.text ?? '') || undefined })
    } else if (event.type === 'activity' && event.accountId === accountId) {
      const own = sessionId()
      if (event.sessionId && own && event.sessionId !== own) return
      const text = event.activity.busy ? event.activity.text?.trim() : ''
      patch(roomId, { line: text || undefined, emoji: (text && event.activity.emoji) || undefined })
    }
  })
}

/**
 * Upstream #89: Grok streams a room turn's reply on its bridge (not as adapter
 * deltas), so feed those snapshots into the same live bubble.
 */
export function trackGrokRoomStream(
  roomId: string,
  accountId: string,
  conversationId: string,
  agentId: string | undefined,
  signal: AbortSignal
): () => void {
  const parts = new Map<string, string>()
  return getBridge()?.grok?.onEvent?.((event) => {
    if (signal.aborted || event.type !== 'stream' || event.conversationId !== conversationId ||
        event.accountId !== accountId || (agentId && event.agentId !== agentId)) return
    // Each event is the whole bubble so far (it may be rewritten), so replace rather than grow.
    const text = stripFinalPrefix(event.text)
    if (text.trim()) parts.set(event.messageId, text)
    else parts.delete(event.messageId)
    patch(roomId, { text: [...parts.values()].join('\n\n') || undefined })
  }) ?? (() => {})
}
