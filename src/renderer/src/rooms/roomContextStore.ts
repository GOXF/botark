/**
 * GOXF 群共享背景的 store 动作（逻辑都在 roomContext.ts，这里只读写 useRooms）。
 * 界面接线等效图确认「开工」后再做。
 */
import { createId } from '@shared/id'
import { freshRoomSession, type CollabRoom, type RoomMessage } from './model'
import {
  distillTargets,
  distillToContext as distillText,
  NEW_TOPIC_TEXT,
  normalizeMemberRoles,
  normalizeSharedContext,
  normalizeSharedSkills,
  ROLE_LIMIT,
  startNewTopicRoom,
  type SharedSkill
} from './roomContext'
import { stopRoom, useRooms } from './roomStore'
import { withDecision, withMemoryState, withoutDecision } from './roomMemory'
import { decisionAuthor, decisionSummary } from './roomMemoryView'

import { withAllowChoice, type AllowChoice } from './handoffAllow'

function updateRoom(id: string, fn: (room: CollabRoom) => CollabRoom) {
  useRooms.setState((s) => ({ rooms: s.rooms.map((r) => (r.id === id ? fn(r) : r)) }))
}

function roomOf(id: string): CollabRoom | undefined {
  return useRooms.getState().rooms.find((r) => r.id === id)
}

/** 设置一位成员的视角（空文字 = 清除）。 */
export function setMemberRole(roomId: string, botId: string, role: string) {
  updateRoom(roomId, (r) => {
    if (!r.members.some((m) => m.botId === botId)) return r
    const next = { ...(r.memberRoles ?? {}), [botId]: role.slice(0, ROLE_LIMIT) }
    return { ...r, memberRoles: normalizeMemberRoles(next, r.members) }
  })
}

/** GOXF #102：设置一位成员的「可交给」。 */
export function setHandoffAllow(roomId: string, botId: string, choice: AllowChoice) {
  updateRoom(roomId, (r) => r.members.some((m) => m.botId === botId) ? { ...r, handoffAllow: withAllowChoice(r, botId, choice) } : r)
}

export function setSharedSkills(roomId: string, skills: SharedSkill[]) {
  updateRoom(roomId, (r) => ({ ...r, sharedSkills: normalizeSharedSkills(skills) }))
}

export function setSharedContext(roomId: string, text: string) {
  updateRoom(roomId, (r) => ({ ...r, sharedContext: normalizeSharedContext(text) }))
}

function distillLabel(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/**
 * 「沉淀为群背景」：把指定消息（不给就取 [FINAL] 或最近一轮回复）摘要追加进群背景。
 * 返回沉淀了几条消息。
 */
export function distillToContext(roomId: string, messageIds?: string[], now = new Date()): number {
  const room = roomOf(roomId)
  if (!room) return 0
  const picked: RoomMessage[] = messageIds?.length
    ? room.messages.filter((m) => messageIds.includes(m.id) && !m.notice)
    : distillTargets(room)
  if (!picked.length) return 0
  const sharedContext = distillText(room.sharedContext, picked, distillLabel(now))
  updateRoom(roomId, (r) => ({ ...r, sharedContext: normalizeSharedContext(sharedContext) }))
  return picked.length
}

/** 「新话题」：停下进行中的轮次，所有成员换新会话并重新收到背景。 */
export function startNewTopic(roomId: string, now = Date.now()) {
  if (!roomOf(roomId)) return
  stopRoom(roomId)
  const marker: RoomMessage = { id: createId('post'), author: 'BotArk', notice: true, localOnly: true, text: NEW_TOPIC_TEXT, createdAt: now }
  updateRoom(roomId, (r) => startNewTopicRoom(r, freshRoomSession, marker))
}

// ---------- GOXF 群记忆（roomMemory.ts）：状态卡、决定记录 ----------

/** 覆盖写状态卡；空文字 = 清掉。 */
export function setRoomMemoryState(roomId: string, text: string, now = Date.now()) {
  updateRoom(roomId, (r) => ({ ...r, memory: withMemoryState(r.memory, text, now) }))
}

/** 追加一条决定（只增）；返回新决定的 id，文字为空时不记。 */
export function addRoomDecision(roomId: string, text: string, sourceId?: string, now = Date.now(), by?: string): string | undefined {
  if (!text.trim()) return undefined
  const id = createId('decision')
  updateRoom(roomId, (r) => ({ ...r, memory: withDecision(r.memory, { id, text, at: now, ...(sourceId ? { sourceId } : {}), ...(by ? { by } : {}) }) }))
  return id
}

/** 消息菜单「记为决定」：把这条消息的摘要追加到决定记录；同一条消息只记一次。返回 'added' | 'exists' | 'empty'。 */
export function recordDecisionFromMessage(roomId: string, messageId: string, now = Date.now()): 'added' | 'exists' | 'empty' {
  const room = roomOf(roomId)
  const message = room?.messages.find((m) => m.id === messageId)
  if (!room || !message || message.notice) return 'empty'
  if (room.memory?.recordedDecisions?.some((d) => d.sourceId === messageId)) return 'exists'
  const text = decisionSummary(message.text)
  if (!text) return 'empty'
  return addRoomDecision(roomId, text, messageId, now, decisionAuthor(message)) ? 'added' : 'empty'
}

/** 「编辑」弹窗保存：覆盖状态卡，并删掉弹窗里移除的决定。 */
export function saveRoomMemoryEdit(roomId: string, stateText: string, removedDecisionIds: ReadonlyArray<string> = [], now = Date.now()) {
  updateRoom(roomId, (r) => {
    let memory = r.memory
    if (stateText.trim() !== (memory?.state?.text ?? '')) memory = withMemoryState(memory, stateText, now)
    for (const id of removedDecisionIds) memory = withoutDecision(memory, id)
    return { ...r, memory }
  })
}

export function removeRoomDecision(roomId: string, decisionId: string) {
  updateRoom(roomId, (r) => ({ ...r, memory: withoutDecision(r.memory, decisionId) }))
}
