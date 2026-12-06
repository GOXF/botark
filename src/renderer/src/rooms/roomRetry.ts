import { isHumanRoomMessage, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import { failureKind } from './roomDeliveryKind'
import { NO_REPLY_ERROR, removeMessages, submitBrief, useRooms } from './roomStore'

/** GOXF: one member to ask again about one message. */
export interface RetryTarget {
  messageId: string
  botId: string
  /** The 本轮… notice that goes away with the retry. */
  noticeId?: string
}

// The notice texts roomFailureNotice writes, plus the older 未取得回复 wording.
const NOTICE_NAME = /^(.+?) (?:已收到消息，本轮还没有回复|本轮未送达|本轮未取得回复|本轮可能已送达，未确认)。$/u

/** Which member a 「X 本轮…」 notice is about, and which message it should answer again. */
export function findRetryTarget(room: Pick<CollabRoom, 'members' | 'messages'>, noticeId: string): RetryTarget | undefined {
  const index = room.messages.findIndex((m) => m.id === noticeId)
  const notice = room.messages[index]
  if (!notice?.notice) return undefined
  for (const message of room.messages.slice(0, index)) {
    const failure = message.failures?.find((f) => f.noticeId === noticeId)
    if (failure) return { messageId: message.id, botId: failure.botId, noticeId }
  }
  const name = NOTICE_NAME.exec(notice.text)?.[1]
  const member = name ? room.members.find((m) => m.name === name) : undefined
  if (!member) return undefined
  // Older notices and turns started by a teammate's post: answer the message just before it.
  const trigger = room.messages
    .slice(0, index)
    .findLast((m) => !m.notice && m.author !== 'Tool' && m.authorBotId !== member.botId)
  return trigger ? { messageId: trigger.id, botId: member.botId, noticeId } : undefined
}

/** Ask one member again to answer the same message; its failure mark and notice go away. */
export function retryRoomMember(roomId: string, target: RetryTarget): boolean {
  const room = useRooms.getState().rooms.find((r) => r.id === roomId)
  const message = room?.messages.find((m) => m.id === target.messageId)
  const member = room?.members.find((m) => m.botId === target.botId)
  if (!room || !message || !member) return false
  const noticeId = target.noticeId ?? message.failures?.find((f) => f.botId === member.botId)?.noticeId
  if (noticeId) removeMessages(roomId, (m) => m.id === noticeId)
  if (message.failures?.some((f) => f.botId === member.botId)) {
    useRooms.setState((s) => ({
      rooms: s.rooms.map((r) => r.id !== roomId ? r : {
        ...r,
        messages: r.messages.map((m) => m.id === message.id && m.failures
          ? withoutFailure(m, member.botId)
          : m)
      })
    }))
  }
  void submitBrief(roomId, message.text || '…', { author: message.author, messageId: message.id, continueFrom: [member] })
  return true
}

function withoutFailure(message: RoomMessage, botId: string): RoomMessage {
  const failures = message.failures?.filter((f) => f.botId !== botId)
  const { failures: _, ...rest } = message
  return failures?.length ? { ...rest, failures } : rest
}

/** GOXF: the state shown under a human message, like a one-to-one bubble's DeliveryState. */
export type RoomDelivery = 'replying' | 'sent' | 'failed' | 'uncertain' | 'no-reply' | 'partial' | undefined

export function roomDeliveryState(
  messages: ReadonlyArray<RoomMessage>,
  messageId: string,
  speaking: boolean
): RoomDelivery {
  const index = messages.findIndex((m) => m.id === messageId)
  const message = messages[index]
  if (!message || !isHumanRoomMessage(message)) return undefined
  const later = messages.slice(index + 1)
  const replied = later.some((m) => Boolean(m.authorBotId))
  const isLatest = !later.some((m) => isHumanRoomMessage(m) && !m.handoff)
  const failures = message.failures ?? []
  if (failures.length) {
    if (replied) return 'partial'
    const kinds = failures.map((f) => failureKind(f, NO_REPLY_ERROR))
    if (kinds.every((k) => k === 'received')) return 'no-reply'
    return kinds.includes('not-sent') ? 'failed' : 'uncertain'
  }
  if (isLatest && speaking) return 'replying'
  return replied ? 'sent' : undefined
}

/** Members a human message can still retry one by one. */
export function retryableMembers(message: RoomMessage, members: ReadonlyArray<RoomMember>): RoomMember[] {
  return (message.failures ?? []).flatMap((f) => members.filter((m) => m.botId === f.botId))
}
