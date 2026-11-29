import type { Bot, ChatMessage } from '@/types'
import { isHumanRoomMessage, stripFinalPrefix, type CollabRoom, type RoomMessage } from './model'

/**
 * GOXF: a group chat as the one-to-one share page's messages. The share page
 * names every bot turn with one bot's name, so each member's turn starts with
 * its own name in bold instead.
 */
export function roomShareItems(room: Pick<CollabRoom, 'id' | 'messages'>): ChatMessage[] {
  return room.messages.flatMap((m) => {
    if (m.notice || m.localOnly || (!m.authorBotId && m.author === 'Tool')) return []
    const human = isHumanRoomMessage(m)
    const body = (human ? m.text : stripFinalPrefix(m.text)).trim()
    const extras = [
      ...(m.attachments ?? []).map((f) => f.name),
      ...(m.media ?? []).map((p) => p.name ?? p.path)
    ]
    const text = body || extras.join(' · ')
    if (!text) return []
    const speaker = human ? (m.author.startsWith('Slack ') ? `**${m.author}**\n\n` : '') : `**${m.author}**\n\n`
    return [{
      id: m.id,
      botId: room.id,
      accountId: '',
      role: human ? 'user' as const : 'bot' as const,
      text: speaker + text,
      createdAt: m.createdAt ?? 0
    }]
  })
}

export type RoomShareScope = 'focus' | 'all' | 'range' | 'single'

/** The messages a scope picks; 'focus' takes a reply together with the message it answered. */
export function selectShareItems(
  items: ChatMessage[],
  scope: RoomShareScope,
  { focusId, firstId, lastId }: { focusId?: string; firstId?: string; lastId?: string }
): ChatMessage[] {
  if (scope === 'all') return items
  const index = items.findIndex((m) => m.id === (scope === 'focus' ? focusId : firstId))
  if (index < 0) return []
  if (scope === 'range') {
    const end = lastId ? items.findIndex((m) => m.id === lastId) : items.length - 1
    return end < index ? [] : items.slice(index, end + 1)
  }
  if (scope === 'single') return items.slice(index, index + 1)
  const start = items[index]?.role === 'bot' ? items.slice(0, index).findLastIndex((m) => m.role === 'user') : -1
  return items.slice(start >= 0 ? start : index, index + 1)
}

/** The share page only reads the name; the rest of Bot is not used for a group chat. */
export function roomShareBot(room: Pick<CollabRoom, 'id' | 'title'>): Bot {
  return { id: room.id, name: room.title } as Bot
}

/** Whether a room message can appear on a share page (used to offer 分享 on a row). */
export function isShareable(message: RoomMessage): boolean {
  return roomShareItems({ id: '', messages: [message] }).length > 0
}
