import type { RoomMessage } from './model'
import { useRooms } from './roomStore'

/** GOXF: the quick reactions, the same three a Grok bubble offers. */
export const QUICK_REACTIONS = ['👍', '❤️', '🔥'] as const

/** Add the emoji, or take it off when it is already there. */
export function toggleReaction(reactions: ReadonlyArray<string> | undefined, emoji: string): string[] {
  const list = reactions ?? []
  return list.includes(emoji) ? list.filter((e) => e !== emoji) : [...list, emoji]
}

function withReactions(message: RoomMessage, reactions: string[]): RoomMessage {
  const { reactions: _, ...rest } = message
  return reactions.length ? { ...rest, reactions } : rest
}

/** Reactions stay on this computer with the group chat; members are not told. */
export function toggleRoomReaction(roomId: string, messageId: string, emoji: string) {
  useRooms.setState((s) => ({
    rooms: s.rooms.map((room) => room.id !== roomId ? room : {
      ...room,
      messages: room.messages.map((m) => m.id === messageId ? withReactions(m, toggleReaction(m.reactions, emoji)) : m)
    })
  }))
}
