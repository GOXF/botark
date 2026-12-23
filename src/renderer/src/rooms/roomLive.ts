import { create } from 'zustand'
import type { AdapterEvent, PlatformAdapter } from '@adapters/types'
import { getBridge } from '@/lib/bridge'
import { cleanRoomReplyText, stripFinalPrefix } from './model'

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

/**
 * `live[roomId]`：房间级（旧接口，向后兼容，最后一个写入的成员）。
 * `members[roomId][botId]`：GOXF 并行模式下每个成员各自的实时气泡。
 */
export const useRoomLive = create<{
  live: Record<string, RoomLive | undefined>
  members: Record<string, Record<string, RoomLive> | undefined>
}>(() => ({ live: {}, members: {} }))

const sameLive = (a: RoomLive, b: RoomLive) => a.text === b.text && a.line === b.line && a.emoji === b.emoji

function patch(roomId: string, p: RoomLive, memberId?: string): void {
  useRoomLive.setState((s) => {
    const prev = s.live[roomId] ?? {}
    const next = { ...prev, ...p }
    const byMember = memberId ? s.members[roomId] ?? {} : undefined
    const memberPrev = byMember?.[memberId!] ?? {}
    const memberNext = { ...memberPrev, ...p }
    const roomNext = memberId ? memberNext : next
    const roomSame = sameLive(prev, roomNext)
    const memberSame = !memberId || sameLive(memberPrev, memberNext)
    if (roomSame && memberSame) return s
    return {
      live: roomSame ? s.live : { ...s.live, [roomId]: roomNext },
      members: memberSame ? s.members : { ...s.members, [roomId]: { ...byMember, [memberId!]: memberNext } }
    }
  })
}

/** 清空房间的实时状态；给了 memberId 只清这一位（房间级退回仍在写的另一位）。 */
export function clearRoomLive(roomId: string, memberId?: string): void {
  useRoomLive.setState((s) => {
    if (!memberId) {
      return s.live[roomId] || s.members[roomId] ? { live: { ...s.live, [roomId]: undefined }, members: { ...s.members, [roomId]: undefined } } : s
    }
    const byMember = s.members[roomId]
    if (!byMember?.[memberId] && !s.live[roomId]) return s
    const rest = Object.fromEntries(Object.entries(byMember ?? {}).filter(([id]) => id !== memberId))
    const remaining = Object.values(rest)
    return {
      live: { ...s.live, [roomId]: remaining.length ? remaining[remaining.length - 1] : undefined },
      members: { ...s.members, [roomId]: remaining.length ? rest : undefined }
    }
  })
}

/** 成员开始回复：先占一个空气泡（还没有字时也显示「正在回复」）。 */
export function startMemberLive(roomId: string, memberId: string): void {
  useRoomLive.setState((s) => s.members[roomId]?.[memberId]
    ? s
    : { members: { ...s.members, [roomId]: { ...s.members[roomId], [memberId]: {} } } })
}

/** 一位成员的实时气泡（并行时按成员分开）。 */
export function memberLive(state: { members: Record<string, Record<string, RoomLive> | undefined> }, roomId: string, botId?: string): RoomLive | undefined {
  return botId ? state.members[roomId]?.[botId] : undefined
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
  sessionId: () => string | undefined,
  memberId?: string
): () => void {
  clearRoomLive(roomId, memberId)
  if (memberId) startMemberLive(roomId, memberId)
  if (typeof adapter.subscribe !== 'function') return () => {}
  const parts = new Map<string, string>()
  return adapter.subscribe((event: AdapterEvent) => {
    if (event.type === 'message_delta' || event.type === 'message') {
      const m = event.type === 'message' ? event.message : event
      if (m.conversationId !== conversationId || m.accountId !== accountId) return
      const id = event.type === 'message' ? event.message.id : event.messageId
      // Upstream #254 / #270: the live bubble hides protocol-only tags too (fast path for plain text).
      patch(roomId, { text: cleanRoomReplyText(mergePart(parts, id, m.text ?? '')) || undefined }, memberId)
    } else if (event.type === 'activity' && event.accountId === accountId) {
      const own = sessionId()
      if (event.sessionId && own && event.sessionId !== own) return
      const text = event.activity.busy ? event.activity.text?.trim() : ''
      patch(roomId, { line: text || undefined, emoji: (text && event.activity.emoji) || undefined }, memberId)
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
  signal: AbortSignal,
  memberId?: string
): () => void {
  const parts = new Map<string, string>()
  return getBridge()?.grok?.onEvent?.((event) => {
    if (signal.aborted || event.type !== 'stream' || event.conversationId !== conversationId ||
        event.accountId !== accountId || (agentId && event.agentId !== agentId)) return
    // Each event is the whole bubble so far (it may be rewritten), so replace rather than grow.
    const text = stripFinalPrefix(event.text)
    if (text.trim()) parts.set(event.messageId, text)
    else parts.delete(event.messageId)
    patch(roomId, { text: [...parts.values()].map(cleanRoomReplyText).filter(Boolean).join('\n\n') || undefined }, memberId)
  }) ?? (() => {})
}
