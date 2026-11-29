import { create } from 'zustand'
import { useConversationTitles } from '@/services/workspaceSync'
import type { RoomMember, RoomMessage } from './model'
import { useRooms } from './roomStore'

/**
 * GOXF: Hark members' replies, read from the projects the room watches.
 * - The room's own session: the reply being written shows as a live bubble
 *   (its finished reply reaches the room through the turn).
 * - Other projects: each assistant reply finished after watching began is
 *   posted to the room once, as that member, with where it came from. Such
 *   posts never start a turn (no @ / handoff) and stay out of Slack.
 */
interface FrameMessage {
  id: string
  role: string
  content: string
  isStreaming: boolean
}

function frameMessages(messages: readonly unknown[]): FrameMessage[] {
  return messages.flatMap((raw) => {
    const m = raw as { id?: unknown; role?: unknown; content?: unknown; isStreaming?: unknown } | null
    if (!m || typeof m.id !== 'string' || typeof m.role !== 'string') return []
    return [{ id: m.id, role: m.role, content: typeof m.content === 'string' ? m.content : '', isStreaming: m.isStreaming === true }]
  })
}

const isAssistant = (m: FrameMessage) => !/^user$/i.test(m.role)

/**
 * Finished assistant replies not seen before. With no `seen` yet the frame is the
 * baseline: everything already finished is history and is not posted. Replies that
 * are still streaming stay unseen until they finish; empty (tool-only) ones are
 * marked seen and skipped.
 */
export function freshReplies(seen: Set<string> | undefined, messages: readonly unknown[]): { seen: Set<string>; fresh: FrameMessage[] } {
  const next = new Set(seen)
  const fresh: FrameMessage[] = []
  for (const m of frameMessages(messages)) {
    if (!isAssistant(m) || m.isStreaming || next.has(m.id)) continue
    next.add(m.id)
    if (seen && m.content.trim()) fresh.push(m)
  }
  return { seen: next, fresh }
}

/** The assistant reply being written right now, if it has text yet. */
export function streamingReply(messages: readonly unknown[]): string | undefined {
  const m = frameMessages(messages).findLast((x) => isAssistant(x) && x.isStreaming)
  return m?.content.trim() ? m.content : undefined
}

export const sourcedPostId = (messageId: string) => `hark-src-${messageId}`

/** Posts a reply from another of the member's projects; false when skipped. */
export function postSourcedReply(roomId: string, botId: string, conversationId: string, reply: { id: string; content: string }): boolean {
  const room = useRooms.getState().rooms.find((r) => r.id === roomId)
  const member = room?.members.find((m) => m.botId === botId)
  const text = reply.content.trim()
  const id = sourcedPostId(reply.id)
  // The room's own session answers through the turn; never post it twice.
  if (!room || !member || !text || member.sessionId === conversationId || room.messages.some((m) => m.id === id)) return false
  const title = useConversationTitles.getState()[conversationId]
  const post: RoomMessage = {
    id, author: member.name, authorBotId: member.botId, text, createdAt: Date.now(),
    localOnly: true, sourceConversationId: conversationId, ...(title ? { sourceTitle: title } : {})
  }
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => (r.id === roomId && !r.messages.some((m) => m.id === id) ? { ...r, messages: [...r.messages, post] } : r))
  }))
  return true
}

/** Live text per (room, member) of a reply being written in the room's session outside a turn. */
export const useRoomMemberStreams = create<Record<string, string | undefined>>(() => ({}))

export const memberStreamKey = (roomId: string, botId: string) => JSON.stringify([roomId, botId])

export function setMemberStream(roomId: string, botId: string, text: string | undefined): void {
  const key = memberStreamKey(roomId, botId)
  useRoomMemberStreams.setState((s) => (s[key] === text ? s : { ...s, [key]: text }))
}

/** Reads one watched project's frames for the room: a live bubble or posted replies. */
export function projectFrameReader(roomId: string, member: Pick<RoomMember, 'botId'>, conversationId: string) {
  let seen: Set<string> | undefined
  let streamed = false
  const sessionOf = () => useRooms.getState().rooms.find((r) => r.id === roomId)?.members.find((m) => m.botId === member.botId)?.sessionId
  return {
    read(messages: readonly unknown[]) {
      const result = freshReplies(seen, messages)
      seen = result.seen
      if (sessionOf() === conversationId) {
        const text = streamingReply(messages)
        streamed = streamed || Boolean(text)
        setMemberStream(roomId, member.botId, text)
        return
      }
      for (const reply of result.fresh) postSourcedReply(roomId, member.botId, conversationId, reply)
    },
    stop() {
      if (streamed) setMemberStream(roomId, member.botId, undefined)
    }
  }
}
