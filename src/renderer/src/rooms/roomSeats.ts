/**
 * GOXF「谁来答」: reads who fills the 总控 / 备用总控 seats for a room and who is online, for
 * roomCoordinator.ts. Kept out of roomStore.ts (already too long); the store only appends the
 * seat to the room and records each step.
 */
import { adapterRegistry } from '@adapters/registry'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'
import type { Bot } from '@/types'
import { freshRoomSession, normalizeMentionName, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import { resolveSeatIds, type CoordinatorSeats, type RouteStep } from './roomCoordinator'
import { lastAnswerer, type RouteProfile } from './roomRouting'

export interface SeatContext {
  seats: CoordinatorSeats
  /** Online members with their name and description. */
  profiles: RouteProfile[]
  lastBotId?: string
  /** Each member's description by bot id, for the 总控's prompt. */
  about: Record<string, string>
}

const isOnline = (member: RoomMember) => {
  const status = adapterRegistry.get(member.platform)?.getStatus(member.accountId)
  return status === 'online' || status === 'attention'
}

/** The room's member for this bot, or a new one (not yet in the room) with a name no member has. */
function seatMember(bot: Bot, room: CollabRoom): RoomMember {
  const existing = room.members.find((m) => m.botId === bot.id)
  if (existing) return existing
  const used = new Set(room.members.map((m) => normalizeMentionName(m.name)))
  const base = bot.name.trim() || bot.id
  const name = used.has(normalizeMentionName(base)) ? `${base} · 总控` : base
  return {
    botId: bot.id, platform: bot.platformId, accountId: bot.activeAccountId,
    agentId: bot.selectedAgentId, name, ...freshRoomSession(bot.platformId)
  }
}

export function seatContext(room: CollabRoom, messages: RoomMessage[] = room.messages): SeatContext {
  const { bots } = useBotStore.getState()
  const prefs = usePrefsStore.getState()
  const ids = resolveSeatIds(
    { coordinatorId: prefs.roomCoordinatorId, backupId: prefs.roomBackupCoordinatorId },
    room,
    (botId) => bots.some((b) => b.id === botId)
  )
  const bot = (id?: string) => (id ? bots.find((b) => b.id === id) : undefined)
  const coordinatorBot = bot(ids.coordinatorId)
  const backupBot = bot(ids.backupId)
  const about: Record<string, string> = {}
  const profiles = room.members.filter(isOnline).map((member) => {
    const b = bots.find((x) => x.id === member.botId)
    if (b?.description) about[member.botId] = b.description
    return { member, text: [member.name, b?.name, b?.description].filter(Boolean).join(' ') }
  })
  return {
    seats: {
      ...(coordinatorBot ? { coordinator: seatMember(coordinatorBot, room) } : {}),
      ...(backupBot ? { backup: seatMember(backupBot, room) } : {})
    },
    profiles,
    lastBotId: lastAnswerer(messages, messages.length),
    about
  }
}

/** The message with one more hand-over step. */
export function withRoute(message: RoomMessage, step: RouteStep): RoomMessage {
  return { ...message, routes: [...(message.routes ?? []), step] }
}
