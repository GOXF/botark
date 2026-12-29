import { inheritWorkspace, toolProtocolBlock } from '@/services/workspaceSources'
import { create } from 'zustand'
import { looksLikeAbort, turnErrorText } from './unaskedStop'
import { FAILURE_LABEL, failureKindOf, type FailureKind } from './failureKind'
import { isTransientReply } from './transientReply'
import { courtesyApplies, isCourtesyReply } from './courtesyReply'
import { normalizeHandoffAllow } from './handoffAllow'
import { normalizeHourlyCap } from './hourlyCap'
import { dailyCapReached, normalizeDailyCap, normalizeRoundMinutes, normalizeUsage, recordUsage, roundMinutesReached } from './usage'
import { QUIET_MARKER, busyLine, busyMembers, isQuietReply, stripQuietMarker } from './quietReply'
import { parseChatControl } from './chatControl'
import { decideRoute, nextSeat, routeWhy, type RouteStep } from './roomCoordinator'
import { seatContext, withRoute, type SeatContext } from './roomSeats'
import { persist, type PersistStorage } from 'zustand/middleware'
import { adapterRegistry } from '@adapters/registry'
import { AdapterError, type AttachmentMeta, type ConnectionStatus, type MuseMediaPart, type MuseToolCall, type IncomingMessage, type SendReceipt } from '@adapters/types'
import { createId } from '@shared/id'
import { handoffPack, rebindMember } from './roomRebind'
import { classifyOutboxSendError, type OutboxItem } from '@shared/outbox'
import { getBridge } from '@/lib/bridge'
import { t } from '@/lib/i18n'
import { cancelPlatformTurn, useBotStore, type DeliverOutcome } from '@/store/botStore'
import { useOutboxStore } from '@/store/outboxStore'
import { createSafeStorage, isSupersededTurnError, SEND_HARD_TIMEOUT_MS, SEND_TIMEOUT_TEXT, SendTimeoutError, withTimeout } from '@/store/delivery'
import { registerLocalRoomsProvider } from '@/lib/workspaceNavigation'
import type { Bot } from '@/types'
import {
  classifyRoomReply,
  cleanRoomReplyText,
  freshRoomSession,
  isGlobalAdmin,
  DEFAULT_ROOM_LIMIT,
  MAX_ROOM_LIMIT,
  isFinal,
  isHumanRoomMessage,
  mentions,
  normalizeMentionName,
  refusesRoomFrame,
  roomBriefKey,
  roomNoticeMember,
  roomRecipient,
  stripFinalPrefix,
  supportsCollabRooms,
  turnPrompt,
  type CollabRoom,
  type SeatTurn,
  type RoomMember,
  type RoomMessage,
  type RoomReference
} from './model'
import { requestedTool } from './toolRequests'
import {
  buildBranchConclusionMessage,
  canBranchRoom,
  createBranchedRoom,
  normalizeRoomBranchOrigin,
  type SendBranchConclusionResult
} from './roomBranch'
import {
  MEMORY_CALLS_PER_TURN,
  advanceRoomMemory,
  isRoomMemoryTool,
  keepUserMemory,
  memoryCallLabel,
  normalizeRoomMemory,
  normalizeRoomPromptBudget,
  resolveRoomPromptBudget,
  rebuildRoomMemory,
  runRoomMemoryQuery,
  setRoomMemoryNotes
} from './roomMemory'
import { createShardedRoomStorage } from './roomStorage'
import {
  clampMaxRelayHops,
  clampMaxRevisitsPerMember,
  evaluateRelayHandoff,
  normalizeAllowRelayReturn,
  normalizeRoomRelayChain,
  recordRelayTurn,
  resolveRoomRelayCaps,
  type RoomRelayPauseReason
} from './roomRelayCaps'
import { COORDINATOR_ROOM_SUFFIX } from './roomTitle'
// Upstream #318: local Projects shared by rooms and 1:1 chats.
import { collectProjectResult, projectAccessFor, projectBriefText, projectsAvailable, useProjects } from '@/projects/projectsClient'
import { snapshotMembers, teamStatusBlock } from './adminContext'
import { clearRoomLive, trackGrokRoomStream, trackRoomTurn } from './roomLive'
import { joinReplyParts, postedBodies } from './replyParts'
import { createWidgetCollector, dropInlineWidgetData, hasWidgets, sanitizeStoredWidgets } from './replyWidgets'
import { attachmentOnlyText, sendableAttachments } from './roomAttachments'
import { fileDeliveryBlock, fileNotices, turnFiles, type CarriedFile } from './roomFiles'
import { deliverRoomFiles } from './roomFileBytes'
import { considerCdpFallback } from '@/services/cdpFallback'
import { normalizeMemberRoles, normalizeSharedContext, normalizeSharedSkills, roomContextFingerprint, withRoomContext } from './roomContext'
import { clampRelayHops, storedWorkflow, workflowOf } from './roomWorkflow'
import { runRoomWorkflow, type WorkflowDeps, type WorkflowTurn } from './roomWorkflowRun'
import { selectRoomsBacking, type RoomsBacking } from './roomFileBacking'
import { failedSendKind, roomFailureNotice, type RoomDeliveryKind } from './roomDeliveryKind'
import { roundCapLive, type RoomRoundCap } from './roundCap'
import { bumpRelayGeneration, relayGeneration, relayTargets } from './relayGeneration'

/** GOXF #75: what the paused-run strip shows: who is up next and how many messages wait for the resume. */
export interface RoomPause {
  at: number
  /** Messages the person sent while paused, told to the next member on resume. */
  queued: number
  /** Who is asked next once resumed, when known. */
  next?: string[]
}

export interface RoomTurnProgress {
  turn: number
  limit: number
  /** Current bot→bot relay hop depth in `auto` rooms (0 = initial human-invoked turn). */
  relayHop?: number
  /** Effective `maxRelayHops` cap for this room. */
  relayHopLimit?: number
}

/** Upstream #249: one member still waiting when a round stopped at its limit. */
export interface RoomQueuedTurnRef {
  botId: string
  triggerId: string
  handoffId?: string
}

export type RoomPauseReason = 'round-limit' | RoomRelayPauseReason

/**
 * Upstream #249: where a round stopped at its limit. GOXF keeps the round's own card (roundCaps, 「继续 / 调高并继续」)
 * as the UI; this mirrors it for callers of `continueRoom` (memory only, cleared with the card).
 * Upstream #339: a relay-cap pause (`reason` set) is recorded here directly (only in rooms that turned the caps on).
 */
export interface RoomRoundLimitPause {
  limit: number
  pending: RoomQueuedTurnRef[]
  /** Which guard paused the room; omitted on legacy round-limit pauses (`'round-limit'`). */
  reason?: RoomPauseReason
  /** Member botIds that tripped a relay cap or had an immediate hand-back blocked. */
  relayMemberBotIds?: string[]
  pendingTool?: {
    botId: string
    name: string
    args: Record<string, unknown>
    postId: string
  }
}

interface SlackDestination {
  channel: string
  thread?: string
  bindingGeneration?: number
}

interface RoomState {
  externalAudiences: Record<string, string | undefined>
  slackDestinations: Record<string, SlackDestination | undefined>
  rooms: CollabRoom[]
  speakers: Record<string, string | undefined>
  liveReplies: Record<string, RoomMessage | undefined>
  turnProgress: Record<string, RoomTurnProgress | undefined>
  /** GOXF: tool calls of the reply being written right now, per room. */
  liveTools: Record<string, MuseToolCall[] | undefined>
  errors: Record<string, string | undefined>
  /** GOXF #69: the 「继续 / 调高并继续」 card of the round that stopped at the auto chat limit, per room (memory only). */
  roundCaps: Record<string, RoomRoundCap | undefined>
  /** GOXF #77: the latest round per room — when it started and how many member turns it sent (memory only). */
  roundUsage?: Record<string, { startedAt: number; sent: number } | undefined>
  /** GOXF #75: the room's paused run, for the status strip (not saved; a restart drops the run anyway). */
  paused?: Record<string, RoomPause | undefined>
  /** Upstream #249: mirror of the live limit card for `continueRoom` (memory only). */
  roundLimitPauses: Record<string, RoomRoundLimitPause | undefined>
}

function legacyRoomStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

// GOXF: Electron saves rooms in a main-process file (migrated once from localStorage).
function roomStorageBacking(): RoomsBacking | undefined {
  return selectRoomsBacking(getBridge()?.rooms, legacyRoomStorage)
}

const ROOMS_STORAGE_KEY = 'botark-collaboration-rooms'

/**
 * Persistence has two backings (GOXF + upstream #164 / #196):
 * - Electron with the rooms bridge: GOXF's main-process file (userData/rooms/rooms.json, one atomic file,
 *   migrated once from localStorage). The file holds one snapshot, so it is written whole (debounced, and
 *   skipped when the rooms array did not change).
 * - No bridge (browser preview, unit tests): upstream's per-room sharded localStorage that rewrites only
 *   the rooms whose transcript changed, with quota-driven compaction.
 */
const usesRoomFile = () => Boolean(getBridge()?.rooms)

let storedRooms: {
  backing: RoomsBacking
  name: string
  rooms?: CollabRoom[]
  version?: number
} | undefined
const safeRoomStorage = createSafeStorage(roomStorageBacking, () => { storedRooms = undefined }, { debounceMs: 350 })

let warnedRoomStorage = false
const shardedRooms = createShardedRoomStorage({
  name: ROOMS_STORAGE_KEY,
  backing: () => (usesRoomFile() ? undefined : legacyRoomStorage()),
  onError: (error) => {
    if (warnedRoomStorage) return
    warnedRoomStorage = true
    console.warn('[rooms] could not save collaboration rooms:', error instanceof Error ? error.name : 'error')
  },
  debounceMs: 350
})

export function flushRoomPersistence(): void {
  safeRoomStorage.flush()
  shardedRooms.flush()
}

export function clearRoomPersistence(): void {
  storedRooms = undefined
  if (usesRoomFile()) safeRoomStorage.removeItem(ROOMS_STORAGE_KEY)
  // Also drops any sharded localStorage copy (browser preview / older upstream format).
  shardedRooms.storage.removeItem(ROOMS_STORAGE_KEY)
}

if (typeof window !== 'undefined') {
  window.addEventListener?.('pagehide', flushRoomPersistence)
  getBridge()?.rooms?.onFlushRequest(flushRoomPersistence)
}

const fileRoomStorage: PersistStorage<Pick<RoomState, 'rooms'>> = {
  getItem(name) {
    const backing = roomStorageBacking()
    const value = safeRoomStorage.getItem(name)
    storedRooms = backing ? { backing, name } : undefined
    return value ? JSON.parse(value) : null
  },
  setItem(name, item) {
    const backing = roomStorageBacking()
    if (!backing) return
    const previous = storedRooms?.backing === backing && storedRooms.name === name ? storedRooms : undefined
    if (previous?.rooms === item.state.rooms && previous.version === item.version) return
    // Picture data stays in memory only: the file stays small, and the member already received it.
    storedRooms = { backing, name, rooms: item.state.rooms, version: item.version }
    safeRoomStorage.setItem(name, () => JSON.stringify(item, (key, v) =>
      key === 'dataBase64' ? undefined
        : key === 'media' && Array.isArray(v) ? v.filter((part: MuseMediaPart) => !part.path?.startsWith('data:'))
          : dropInlineWidgetData(key, v)))
  },
  removeItem(name) {
    storedRooms = undefined
    safeRoomStorage.removeItem(name)
  }
}

const roomStorage: PersistStorage<Pick<RoomState, 'rooms'>> = {
  getItem: (name) => (usesRoomFile() ? fileRoomStorage.getItem(name) : shardedRooms.storage.getItem(name)),
  setItem: (name, item) => (usesRoomFile() ? fileRoomStorage.setItem(name, item) : shardedRooms.storage.setItem(name, item)),
  removeItem: (name) => (usesRoomFile() ? fileRoomStorage.removeItem(name) : shardedRooms.storage.removeItem(name))
}

export const useRooms = create<RoomState>()(
  persist(
    (): RoomState => ({
      rooms: [],
      speakers: {},
      liveReplies: {},
      turnProgress: {},
      liveTools: {},
      errors: {},
      roundCaps: {},
      roundLimitPauses: {},
      slackDestinations: {},
      externalAudiences: {}
    }),
    {
      name: ROOMS_STORAGE_KEY,
      storage: roomStorage,
      partialize: (s) => ({ rooms: s.rooms }),
      onRehydrateStorage: () => (state) => {
        if (!state) return
        if (usesRoomFile()) {
          if (storedRooms) {
            storedRooms.rooms = state.rooms
            storedRooms.version = 0
          }
        } else {
          shardedRooms.rebindRestored(state.rooms)
        }
      },
      merge: (persisted, current) => {
        const raw = persisted && typeof persisted === 'object' ? (persisted as { rooms?: unknown }) : {}
        const safeRooms = Array.isArray(raw.rooms)
          ? raw.rooms
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string'))
              .map((r) => ({
                id: String(r.id),
                title: typeof r.title === 'string' && r.title.trim() ? r.title : '协作讨论',
                pinned: typeof r.pinned === 'boolean' ? r.pinned : undefined,
                // Upstream #265: unread badge and the room's own appearance.
                unread: typeof r.unread === 'number' && Number.isFinite(r.unread) && r.unread > 0 ? Math.floor(r.unread) : undefined,
                avatar: typeof r.avatar === 'string' ? r.avatar : undefined,
                avatarShape: typeof r.avatarShape === 'string' ? r.avatarShape : undefined,
                avatarColor: typeof r.avatarColor === 'string' ? r.avatarColor : undefined,
                members: Array.isArray(r.members) ? (r.members as RoomMember[]).map((m) => ({
                  ...m,
                  cursor: typeof m.cursor === 'number' && Number.isFinite(m.cursor) ? Math.max(0, Math.floor(m.cursor)) : 0,
                  ...(typeof m.briefKey === 'string' ? { briefKey: m.briefKey } : {})
                })) : [],
                messages: Array.isArray(r.messages) ? (r.messages as RoomMessage[]).map((m) =>
                  sanitizeStoredWidgets(r.finalId && m?.id === r.finalId ? { ...m, final: true } : m)
                ) : [],
                mode: r.mode === 'manual' ? ('manual' as const) : ('auto' as const),
                limit: typeof r.limit === 'number' && r.limit > 0 ? Math.min(MAX_ROOM_LIMIT, Math.round(r.limit)) : DEFAULT_ROOM_LIMIT,
                brief: typeof r.brief === 'string' ? r.brief : '',
                coordinatorId: typeof r.coordinatorId === 'string' ? r.coordinatorId : undefined,
                adminScope: r.adminScope === 'room' && typeof r.coordinatorId === 'string' ? ('room' as const) : undefined,
                coordinatorPick: storedCoordinatorPick(r.coordinatorPick),
                slackParent: typeof r.slackParent === 'string' ? r.slackParent : undefined,
                slackChannel: typeof r.slackChannel === 'string' ? r.slackChannel : undefined,
                slackThread: typeof r.slackThread === 'string' ? r.slackThread : undefined,
                finalId: typeof r.finalId === 'string' ? r.finalId : undefined,
                createdAt: typeof r.createdAt === 'number' ? r.createdAt : undefined,
                handoffChain: Array.isArray(r.handoffChain) ? r.handoffChain.filter((x): x is string => typeof x === 'string') : undefined,
                handoffUnread: r.handoffUnread === true ? true : undefined,
                memberRoles: normalizeMemberRoles(r.memberRoles),
                handoffAllow: normalizeHandoffAllow(r.handoffAllow),
                hourlyCap: normalizeHourlyCap(r.hourlyCap),
                dailyCap: normalizeDailyCap(r.dailyCap),
                roundMinutes: normalizeRoundMinutes(r.roundMinutes),
                usage: normalizeUsage(r.usage),
                sharedSkills: normalizeSharedSkills(r.sharedSkills),
                sharedContext: normalizeSharedContext(r.sharedContext),
                topicStartId: typeof r.topicStartId === 'string' ? r.topicStartId : undefined,
                routeMode: r.routeMode === 'simple' || r.routeMode === 'score' ? (r.routeMode as 'simple' | 'score') : undefined,
                workflow: storedWorkflow(r.workflow),
                relayHops: clampRelayHops(r.relayHops),
                memory: r.memory !== undefined ? normalizeRoomMemory(r.memory) : undefined,
                promptBudget: r.promptBudget !== undefined ? normalizeRoomPromptBudget(r.promptBudget) : undefined,
                branchOrigin: r.branchOrigin !== undefined ? normalizeRoomBranchOrigin(r.branchOrigin) : undefined,
                // Upstream #339: relay loop-prevention caps and the current relay chain.
                ...(r.maxRelayHops !== undefined ? { maxRelayHops: clampMaxRelayHops(r.maxRelayHops) } : {}),
                ...(r.maxRevisitsPerMember !== undefined
                  ? { maxRevisitsPerMember: clampMaxRevisitsPerMember(r.maxRevisitsPerMember) }
                  : {}),
                ...(r.allowRelayReturn !== undefined
                  ? { allowRelayReturn: normalizeAllowRelayReturn(r.allowRelayReturn) }
                  : {}),
                ...(r.relayChain !== undefined && normalizeRoomRelayChain(r.relayChain)
                  ? { relayChain: normalizeRoomRelayChain(r.relayChain) }
                  : {})
              }))
          : []
        return { ...current, rooms: safeRooms }
      }
    }
  )
)

registerLocalRoomsProvider(() => useRooms.getState().rooms)

const isConnectedStatus = (status?: ConnectionStatus) =>
  status === 'online' || status === 'attention' || status === 'busy'

export { DEFAULT_ROOM_LIMIT, MAX_ROOM_LIMIT }
/** A hard stop for one run whatever counts, so nothing loops forever. */
const RUN_SAFETY_TURNS = 200
const WORKFLOW_SAFETY_STEPS = 200

/** Does this queued turn count against the room's limit? Only replies to another bot's message do. */
export function isAutoTurn(item: { trigger: RoomMessage }): boolean {
  const t = item.trigger
  if (t.author === 'Tool') return false
  return Boolean(t.authorBotId || t.notice)
}

/** GOXF #69: stop at the limit with a card (who is waiting, 继续 / 调高并继续) and keep the queue for it. */
function showRoundCap(id: string, room: CollabRoom, queue: RoomQueueItem[], slackDestination?: SlackDestination, kind?: RoomRoundCap['kind'], limit?: number) {
  const capId = createId('cap')
  const waiting = [...new Set(queue.map(({ member }) => member.name))]
  const afterId = roomById(id)?.messages.at(-1)?.id
  bumpRelayGeneration(id, 'cap')
  capQueues.set(id, { capId, queue: [...queue], slackDestination })
  useRooms.setState((s) => ({
    roundCaps: { ...s.roundCaps, [id]: {
      id: capId, waiting, afterId,
      ...(kind === 'daily' ? { kind, limit: room.dailyCap ?? 0 } : kind === 'minutes' ? { kind, limit: room.roundMinutes ?? 0 } : { limit: room.limit })
    } },
    // Upstream #249 mirror for continueRoom callers.
    roundLimitPauses: { ...s.roundLimitPauses, [id]: {
      limit: kind === 'daily' ? room.dailyCap ?? 0 : kind === 'minutes' ? room.roundMinutes ?? 0 : limit ?? room.limit,
      pending: queue.map(({ member, trigger, handoff }) => ({
        botId: member.botId, triggerId: trigger.id, ...(handoff ? { handoffId: handoff.id } : {})
      }))
    } }
  }))
  // Upstream #244: follow-ups queued in the outbox for this room wait for the card too.
  pauseRoomOutboxForRoundLimit(id)
}

/** GOXF #77: count one member turn in the room's usage (saved) and the current round (memory). */
function noteUsage(id: string, botId: string, turn: { waitMs: number } | 'failed') {
  update(id, (r) => ({ ...r, usage: recordUsage(r.usage, botId, turn) }))
  if (turn === 'failed') return
  useRooms.setState((s) => {
    const round = s.roundUsage?.[id]
    return round ? { roundUsage: { ...s.roundUsage, [id]: { ...round, sent: round.sent + 1 } } } : {}
  })
}

/**
 * GOXF #69: the limit card's buttons. Resumes the stopped round from the members still waiting, counting
 * from zero; with `raiseTo`, first sets the room's limit (群设置) to it. Only the card of the round that just
 * stopped works (pibot checks `roundLimitId`); an old card folds away and returns false.
 */
export async function continueRoundCap(id: string, capId: string, raiseTo?: number, limitOverride?: number): Promise<boolean> {
  const state = useRooms.getState()
  const cap = state.roundCaps?.[id]
  const room = roomById(id)
  const pending = capQueues.get(id)
  const running = runs.has(id) || Boolean(state.speakers[id])
  if (!room || !cap || cap.id !== capId || pending?.capId !== capId || !pending.queue.length ||
      !roundCapLive(cap, room.messages, running) || (raiseTo !== undefined && raiseTo <= cap.limit)) {
    if (cap?.id === capId) expireRoundCap(id)
    return false
  }
  if (raiseTo !== undefined) {
    updateRoomConfig(id, cap.kind === 'daily' ? { dailyCap: raiseTo } : cap.kind === 'minutes' ? { roundMinutes: raiseTo } : { limit: raiseTo })
  }
  // Upstream #339: continuing from a stop starts a fresh relay chain window.
  if (room.relayChain) update(id, (r) => ({ ...r, relayChain: undefined }))
  const anchor = room.messages.at(-1)!
  // Upstream #244: follow-ups the outbox holds for this room (busy / offline members) join the resumed round.
  const resumeQueue = await withDeferredOutboxTurns(room, pending.queue)
  await submitBrief(id, anchor.text || '…', {
    author: anchor.author, messageId: anchor.id, resumeQueue, slackDestination: pending.slackDestination,
    // GOXF #77 「放行这一次」: the waiting member gets one turn past the budget, then it stops again.
    ...(cap.kind && raiseTo === undefined ? { budgetPass: 1 } : {}),
    ...(!cap.kind && raiseTo === undefined && limitOverride !== undefined ? { limitOverride } : {})
  })
  return true
}

/**
 * Upstream #249: resume a round stopped at its limit for another `extraRounds` auto turns (default: the
 * room's limit) without a new brief and without resetting sessions, cursors or room memory. In GOXF this
 * is the limit card's 「继续」 (continueRoundCap); a stale or missing card does nothing.
 */
export async function continueRoom(id: string, extraRounds?: number): Promise<void> {
  const cap = useRooms.getState().roundCaps?.[id]
  const limitOverride = typeof extraRounds === 'number' && Number.isFinite(extraRounds)
    ? Math.max(1, Math.min(MAX_ROOM_LIMIT, Math.round(extraRounds)))
    : undefined
  if (cap && !cap.expired) {
    await continueRoundCap(id, cap.id, undefined, limitOverride)
    return
  }
  // Upstream #244: no live limit card, but follow-ups for busy / offline members wait in the outbox
  // (round-limit or not paused): run them now; manual / room-stopped / auth holds stay held.
  if (runs.has(id)) return
  reconcileRooms(id)
  const room = roomById(id)
  const anchor = room?.messages.at(-1)
  if (!room || !anchor) return
  // Upstream #249: a round-limit pause recorded without a card (no GOXF card for it) resumes its waiting turns too.
  const pause = useRooms.getState().roundLimitPauses[id]
  const byId = new Map(room.messages.map((m) => [m.id, m]))
  const waiting: RoomQueueItem[] = (pause?.pending ?? []).flatMap((ref) => {
    const member = room.members.find((m) => m.botId === ref.botId)
    const trigger = byId.get(ref.triggerId) ?? anchor
    const handoff = ref.handoffId ? byId.get(ref.handoffId) : undefined
    // Upstream #339: a resumed hand-off restarts the relay chain at depth 1.
    const relayDepth = handoff?.authorBotId && member?.botId !== room.coordinatorId ? 1 : 0
    return member ? [{ member, trigger, ...(handoff ? { handoff } : {}), relayDepth }] : []
  })
  if (pause) {
    useRooms.setState((s) => ({ roundLimitPauses: { ...s.roundLimitPauses, [id]: undefined } }))
    // Upstream #339: resuming from a pause starts a fresh relay chain window.
    if (room.relayChain) update(id, (r) => ({ ...r, relayChain: undefined }))
    if (pause.reason && pause.reason !== 'round-limit') setError(id)
  }
  const resumeQueue = await withDeferredOutboxTurns(room, waiting)
  if (!resumeQueue.length) return
  await submitBrief(id, anchor.text || '…', {
    author: anchor.author, messageId: anchor.id, resumeQueue,
    ...(limitOverride !== undefined ? { limitOverride } : {})
  })
}

const turnRefKey = (botId: string, triggerId: string, handoffId?: string) => JSON.stringify([botId, triggerId, handoffId ?? null])

/**
 * Upstream #244 in GOXF terms: the room's queued outbox follow-ups (queues not paused, or paused only by
 * the round limit) as round turns. A waiting turn that matches an outbox item takes its id (claimed just
 * before it is sent, so it is never sent twice); the rest are appended. Round-limit holds are lifted.
 */
async function withDeferredOutboxTurns(room: CollabRoom, waiting: readonly RoomQueueItem[]): Promise<RoomQueueItem[]> {
  const outbox = useOutboxStore.getState()
  const deferredQueues = Object.values(outbox.queues).filter((q) =>
    q.target.kind === 'room-member' && q.target.roomId === room.id && q.items.length > 0 &&
    (!q.paused || q.paused.reason === 'round-limit'))
  if (!deferredQueues.length) return [...waiting]
  const byId = new Map(room.messages.map((m) => [m.id, m]))
  const fallbackTrigger = room.messages.at(-1)
  const outboxByRef = new Map<string, string>()
  for (const deferred of deferredQueues) {
    for (const item of deferred.items) {
      if (item.status === 'sending' || item.target.kind !== 'room-member' || !item.roomTriggerId) continue
      const ref = turnRefKey(item.target.memberBotId, item.roomTriggerId, item.roomHandoffId)
      if (!outboxByRef.has(ref)) outboxByRef.set(ref, item.id)
    }
  }
  const paired = new Set<string>()
  const queue: RoomQueueItem[] = waiting.map((item) => {
    if (item.outboxItemId) return item
    const pairedId = outboxByRef.get(turnRefKey(item.member.botId, item.trigger.id, item.handoff?.id))
    if (!pairedId || paired.has(pairedId)) return item
    paired.add(pairedId)
    return { ...item, outboxItemId: pairedId }
  })
  for (const deferred of deferredQueues) {
    const deferredTarget = deferred.target
    if (deferredTarget.kind !== 'room-member') continue
    const member = room.members.find((m) => m.botId === deferredTarget.memberBotId)
    if (!member) continue
    if (deferred.paused?.reason === 'round-limit') await outbox.resume(deferred.key).catch(() => undefined)
    for (const item of deferred.items) {
      if (item.status === 'sending' || paired.has(item.id)) continue
      const baseTrigger = (item.roomTriggerId ? byId.get(item.roomTriggerId) : undefined) ?? fallbackTrigger
      const trigger: RoomMessage = baseTrigger && item.text.trim() && item.text.trim() !== baseTrigger.text
        ? { ...baseTrigger, text: item.text.trim() }
        : baseTrigger ?? { id: item.id, author: 'User', text: item.text, createdAt: Date.now() }
      const handoff = item.roomHandoffId ? byId.get(item.roomHandoffId) : undefined
      queue.push({ member, trigger, ...(handoff ? { handoff } : {}), outboxItemId: item.id })
    }
  }
  return queue
}

/** Upstream #244: a turn for a busy / disconnected member waits in the outbox with the round budget it had left. */
async function enqueueDeferredRoomTurn(roomId: string, member: RoomMember, turn: RoomQueueItem, roundBudget: number): Promise<void> {
  const text = (turn.handoff?.text ?? turn.trigger.text).trim() || `@${member.name}`
  // Awaited (unlike upstream's fire-and-forget) so the item is queued before the round moves on.
  await useOutboxStore
    .getState()
    .enqueue({
      id: createId('out'),
      target: { kind: 'room-member', roomId, memberBotId: member.botId, accountId: member.accountId },
      text,
      roomTriggerId: turn.trigger.id,
      ...(turn.handoff ? { roomHandoffId: turn.handoff.id } : {}),
      roomRoundBudget: roundBudget
    })
    .catch(() => undefined)
}

/**
 * Upstream #244: deliver the head queued follow-up for a room member (called by the outbox dispatcher)
 * through the normal GOXF round, within the round budget it had left. A live limit card (GOXF #69) holds
 * it: the turn joins the card's waiting list and goes out with 「继续」.
 */
export async function deliverQueuedRoomMemberTurn(
  item: OutboxItem,
  hooks?: { onAccepted?: () => void }
): Promise<DeliverOutcome> {
  const target = item.target
  if (target.kind !== 'room-member') {
    return { ok: false, accepted: false, error: 'Invalid room outbox target', failureKind: 'adapter-error' }
  }
  const roomId = target.roomId
  if (runs.has(roomId)) return { ok: false, accepted: false, failureKind: 'busy-offline' }
  const room = roomById(roomId)
  if (!room) return { ok: false, accepted: false, error: 'Room no longer exists', failureKind: 'adapter-error' }
  const member = room.members.find((m) => m.botId === target.memberBotId)
  if (!member) return { ok: false, accepted: false, error: 'Room member no longer exists', failureKind: 'adapter-error' }
  if (isRoomMemberUnavailable(member)) {
    return { ok: false, accepted: false, error: `@${member.name} 正忙或已断开连接`, failureKind: 'busy-offline' }
  }
  const byId = new Map(room.messages.map((m) => [m.id, m]))
  const baseTrigger = (item.roomTriggerId ? byId.get(item.roomTriggerId) : undefined) ?? room.messages.at(-1)
  const trigger: RoomMessage = baseTrigger && item.text.trim() && item.text.trim() !== baseTrigger.text
    ? { ...baseTrigger, text: item.text.trim() }
    : baseTrigger ?? { id: item.id, author: 'User', text: item.text, createdAt: Date.now() }
  const handoff = item.roomHandoffId ? byId.get(item.roomHandoffId) : undefined
  // Upstream #339: a queued hand-off continues the room's relay chain one hop deeper.
  const invokedByBotId = handoff?.authorBotId
  const relayDepth = invokedByBotId && member.botId !== room.coordinatorId ? (room.relayChain?.hops ?? 0) + 1 : 0
  const turn: RoomQueueItem = { member, trigger, ...(handoff ? { handoff } : {}), relayDepth }
  const ref: RoomQueuedTurnRef = { botId: member.botId, triggerId: trigger.id, ...(handoff ? { handoffId: handoff.id } : {}) }
  // Upstream #339: a relay-cap pause holds queued turns until 「继续」.
  const relayPause = useRooms.getState().roundLimitPauses[roomId]
  if (relayPause?.reason && relayPause.reason !== 'round-limit') {
    const merged = mergeRoundLimitPause(roomId, { limit: relayPause.limit, reason: relayPause.reason, pending: [ref] })
    pauseRoomOutboxForRoundLimit(roomId)
    setError(roomId, formatRoomPauseError(roomId, merged))
    return { ok: false, accepted: false, error: 'Room round limit reached', failureKind: 'adapter-error' }
  }
  const cap = useRooms.getState().roundCaps?.[roomId]
  const budget = item.roomRoundBudget ?? room.limit
  if (cap && !cap.expired && roundCapLive(cap, room.messages, false)) {
    const held = capQueues.get(roomId)
    if (held && held.capId === cap.id && !held.queue.some((q) => q.member.botId === member.botId && q.trigger.id === trigger.id)) {
      held.queue.push(turn)
      useRooms.setState((s) => {
        const mirror = s.roundLimitPauses[roomId]
        return {
          roundCaps: { ...s.roundCaps, [roomId]: { ...cap, waiting: cap.waiting.includes(member.name) ? cap.waiting : [...cap.waiting, member.name] } },
          // Upstream #249 mirror of the card's waiting list.
          ...(mirror ? { roundLimitPauses: { ...s.roundLimitPauses, [roomId]: { ...mirror, pending: [...mirror.pending, ref] } } } : {})
        }
      })
    }
    pauseRoomOutboxForRoundLimit(roomId)
    return { ok: false, accepted: false, error: 'Room round limit reached', failureKind: 'adapter-error' }
  }
  // No budget left: held for the limit card (upstream holds it for continueRoom), never sent as a paid turn.
  if (budget <= 0) {
    showRoundCap(roomId, room, [turn], roomSlackDestination(room), undefined, room.limit)
    setError(roomId, formatRoundLimitError(roomId, room.limit, [{ botId: member.botId, triggerId: trigger.id, ...(handoff ? { handoffId: handoff.id } : {}) }]))
    return { ok: false, accepted: false, error: 'Room round limit reached', failureKind: 'adapter-error' }
  }
  if (handoff && invokedByBotId && relayCapsActive(room) && (!room.coordinatorId || member.botId !== room.coordinatorId)) {
    const evaluation = evaluateRelayHandoff({
      room,
      speakerBotId: invokedByBotId,
      speakerDepth: room.relayChain?.hops ?? 0,
      targetBotIds: [member.botId]
    })
    if (evaluation.pauseReason) {
      const merged = mergeRoundLimitPause(roomId, {
        limit: evaluation.pauseLimit!,
        reason: evaluation.pauseReason,
        relayMemberBotIds: evaluation.blockedBotIds,
        pending: [{ botId: member.botId, triggerId: trigger.id, handoffId: handoff.id }]
      })
      pauseRoomOutboxForRoundLimit(roomId)
      setError(roomId, formatRoomPauseError(roomId, merged))
      return { ok: false, accepted: false, error: 'Room round limit reached', failureKind: 'adapter-error' }
    }
  }
  let settled: DeliverOutcome | undefined
  // The round resumes from a message already in the room (the trigger, else the latest one).
  const anchor = byId.has(trigger.id) ? trigger : room.messages.at(-1) ?? trigger
  await submitBrief(roomId, anchor.text || '…', {
    author: anchor.author, messageId: anchor.id, resumeQueue: [turn],
    limitOverride: budget,
    tracked: {
      botId: member.botId,
      ...(hooks?.onAccepted ? { onAccepted: hooks.onAccepted } : {}),
      onSettled: (outcome) => { settled = outcome }
    }
  })
  return settled ?? { ok: false, accepted: false, failureKind: 'stopped' }
}

function turnLockKey(member: Pick<RoomMember, 'accountId' | 'agentId'>): string {
  return member.agentId ? `${member.accountId}::${member.agentId}` : member.accountId
}

/**
 * Publish the workspace over HTTP so a member that refuses the external
 * `[TOOL]` protocol can still read and write it with its own web tools.
 * Returns the prompt fragment to append, or an empty string when the portal
 * could not be started.
 */
async function openWorkspacePortal(scope: string): Promise<string> {
  const bridge = getBridge()?.workspacePortal
  if (!bridge) return ''
  try {
    const state = await bridge.manage({ op: 'open', scope })
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('botark:workspace-portal-updated', { detail: { scope } }))
    }
    if (!state.running || !state.entryUrl) return ''
    return (
      `\n\n本机工作区已挂载为在线文档：${state.entryUrl}\n` +
      '需要查看、搜索或修改工作区时，用你的网页抓取工具打开这个地址，按页面上的说明操作即可。'
    )
  } catch {
    return ''
  }
}

function findBotForMember(member: RoomMember, bots: Bot[], occupiedIds: ReadonlySet<string>): Bot | undefined {
  return (
    bots.find((b) => b.id === member.botId) ??
    bots.find(
      (b) =>
        !occupiedIds.has(b.id) &&
        b.platformId === member.platform &&
        (b.activeAccountId === member.accountId || b.accountIds?.includes(member.accountId)) &&
        (!member.agentId || b.selectedAgentId === member.agentId)
    )
  )
}

function reconcileRoomMemberList(
  members: RoomMember[],
  bots: Bot[],
  accounts: Record<string, { handle?: string } | undefined>
): { members: RoomMember[]; changed: boolean } {
  let changed = false
  const usedNames = new Set<string>()
  const eligibleMembers = members.filter((member) => {
    if (supportsCollabRooms(member.platform)) return true
    changed = true
    return false
  })
  const occupiedIds = new Set(eligibleMembers.map((member) => member.botId))
  const next = eligibleMembers.map((member) => {
    const bot = findBotForMember(member, bots, occupiedIds)
    if (!bot) {
      usedNames.add(normalizeMentionName(member.name))
      return member
    }
    const nextBotId = bot.id || member.botId
    occupiedIds.add(nextBotId)
    const nextAccountId =
      bot.activeAccountId ||
      (bot.accountIds?.includes(member.accountId) ? member.accountId : bot.accountIds?.[0]) ||
      member.accountId
    const nextAgentId = bot.selectedAgentId
    const rawName = bot.name?.trim()
    let nextName = member.name
    if (rawName) {
      const handle = accounts[nextAccountId]?.handle?.trim()
      const escapedRaw = rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const matchesWithHandle =
        Boolean(handle) && member.name.toLowerCase() === `${rawName} · ${handle}`.toLowerCase()
      const matchesWithNum = new RegExp(`^${escapedRaw} \\(\\d+\\)$`, 'i').test(member.name)
      if (
        member.name.toLowerCase() === rawName.toLowerCase() ||
        matchesWithHandle ||
        matchesWithNum
      ) {
        nextName = member.name
      } else {
        nextName = rawName
      }
      if (usedNames.has(normalizeMentionName(nextName))) {
        if (handle && !usedNames.has(normalizeMentionName(`${rawName} · ${handle}`))) {
          nextName = `${rawName} · ${handle}`
        } else {
          let n = 2
          while (usedNames.has(normalizeMentionName(`${rawName} (${n})`))) n++
          nextName = `${rawName} (${n})`
        }
      }
    }
    usedNames.add(normalizeMentionName(nextName))
    const resetSession = nextAccountId !== member.accountId || nextAgentId !== member.agentId
    if (
      nextBotId !== member.botId ||
      nextAccountId !== member.accountId ||
      nextAgentId !== member.agentId ||
      nextName !== member.name
    ) {
      changed = true
      return {
        ...member,
        botId: nextBotId,
        accountId: nextAccountId,
        agentId: nextAgentId,
        name: nextName,
        ...(resetSession ? freshRoomSession(member.platform) : {})
      }
    }
    return member
  })
  return { members: changed ? next : members, changed }
}

function initialMember(bot: Bot): RoomMember {
  return {
    botId: bot.id, platform: bot.platformId, accountId: bot.activeAccountId,
    agentId: bot.selectedAgentId, name: bot.name.trim() || bot.id, ...freshRoomSession(bot.platformId)
  }
}

function revokeCoordination(room: CollabRoom): CollabRoom {
  stopRoom(room.id)
  return {
    ...room, coordinatorId: undefined, mode: 'manual',
    members: room.members.filter((m) => m.botId === room.coordinatorId)
  }
}

export function setRoomAdministrator(botId: string, enabled: boolean) {
  const existing = useRooms.getState().rooms.find((r) => isGlobalAdmin(r) && r.coordinatorId === botId)
  if (existing) {
    if (!enabled) update(existing.id, revokeCoordination)
    return existing.id
  }
  const { bots, accounts } = useBotStore.getState()
  const owner = bots.find((b) => b.id === botId)
  if (!enabled || !owner || !supportsCollabRooms(owner.platformId)) return
  const members = [owner, ...bots.filter((b) => b !== owner && supportsCollabRooms(b.platformId))].map(initialMember)
  const room: CollabRoom = {
    id: createId('room'), title: owner.name + COORDINATOR_ROOM_SUFFIX, coordinatorId: owner.id,
    members: reconcileRoomMemberList(members, bots, accounts).members,
    messages: [], brief: '', mode: 'auto', limit: DEFAULT_ROOM_LIMIT, createdAt: Date.now()
  }
  useRooms.setState((s) => ({ rooms: [...s.rooms, room] }))
  return room.id
}

function reconcileRooms(targetRoomId?: string) {
  const { bots, accounts } = useBotStore.getState()
  const { rooms } = useRooms.getState()
  let anyChanged = false
  const nextRooms = rooms.map((room) => {
    if (targetRoomId && room.id !== targetRoomId) return room
    let members = room.members
    if (room.coordinatorId && !isGlobalAdmin(room) && !members.some((m) => m.botId === room.coordinatorId)) {
      // A group chat's administrator left the room: back to plain relay.
      anyChanged = true
      stopRoom(room.id)
      room = { ...room, coordinatorId: undefined, adminScope: undefined }
    }
    if (isGlobalAdmin(room)) {
      const owner = bots.find((b) => b.id === room.coordinatorId)
      const original = members.find((m) => m.botId === room.coordinatorId)
      if (!owner || !supportsCollabRooms(owner.platformId) || owner.activeAccountId !== original?.accountId || owner.selectedAgentId !== original?.agentId) {
        anyChanged = true
        return revokeCoordination(room)
      }
      const roster = [owner, ...bots.filter((b) => b !== owner && supportsCollabRooms(b.platformId))].map((b) =>
        members.find((m) => m.botId === b.id) ?? initialMember(b)
      )
      if (roster.length !== members.length || roster.some((m, i) => m !== members[i])) {
        stopRoom(room.id)
        members = roster
      }
    }
    const res = reconcileRoomMemberList(members, bots, accounts)
    if (!res.changed && members === room.members) return room
    anyChanged = true
    if (res.members.some((m, i) => m.accountId !== members[i]!.accountId || m.agentId !== members[i]!.agentId)) {
      stopRoom(room.id)
    }
    return { ...room, members: res.members }
  })
  if (anyChanged) {
    useRooms.setState({ rooms: nextRooms })
  }
}

useBotStore.subscribe((state, prev) => {
  if (state.bots !== prev.bots) {
    reconcileRooms()
  }
})

const pendingTurns = new Map<string, Promise<unknown>>()
type RoomRun = {
  controller: AbortController
  finished: Promise<void>
  finish: () => void
  slackDestination?: SlackDestination
  /** The running turn queue and who is answering now, so a follow-up can join this round. */
  queue?: RoomQueueItem[]
  speaker?: RoomMember
  /** GOXF 谁在忙：工作流这一批同时发言的成员（并行 / 接力同一跳）。 */
  batch?: RoomMember[]
  /** GOXF #75: set while paused; the run waits on it before sending the next turn. */
  pause?: { promise: Promise<void>; release: () => void; at: number; posts: RoomMessage[] }
}
/** GOXF: seat = this turn answers as the 总控 / 备用总控 (roomCoordinator.ts); why = its reason. */
type RoomQueueItem = {
  member: RoomMember; trigger: RoomMessage; handoff?: RoomMessage; seat?: SeatTurn['seat']; why?: string
  /** Upstream #244: present when a queued outbox follow-up was folded in; released only once actually dispatched. */
  outboxItemId?: string
  /** Upstream #339: bot→bot relay depth within the current autonomous chain (0 = human-triggered). */
  relayDepth?: number
  /** Upstream #339: true when resuming the same member after a workspace tool call. */
  toolContinuation?: boolean
}
const runs = new Map<string, RoomRun>()
/** GOXF #69: who was still waiting when a round stopped at the limit, keyed by room; only the card with this id may resume it. */
const capQueues = new Map<string, { capId: string; queue: RoomQueueItem[]; slackDestination?: SlackDestination }>()

/** Upstream #339: the queue's waiting turns as refs (for a relay-cap pause). */
function snapshotQueue(queue: readonly RoomQueueItem[]): RoomQueuedTurnRef[] {
  return queue.map(({ member, trigger, handoff }) => ({
    botId: member.botId,
    triggerId: trigger.id,
    ...(handoff ? { handoffId: handoff.id } : {})
  }))
}

export type RoomRunLifecyclePhase = 'queued' | 'connecting' | 'streaming' | 'waiting_tool' | 'retrying'

export interface RoomRunLifecycleEvent {
  type: 'start' | 'phase' | 'activity' | 'end'
  roomId: string
  phase?: RoomRunLifecyclePhase
  botId?: string
  /** Short non-sensitive status label (phase or tool name) — never prompt or message text. */
  summary?: string
}

/** Only plain tool identifiers may surface in `list_active_runs[].lastSummary`, never arbitrary bot prose. */
const SAFE_ROOM_TOOL_NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/

let roomRunObserver: ((event: RoomRunLifecycleEvent) => void) | undefined

/** Upstream #303: observe local room-turn lifecycle transitions (used by the Dispatch MCP Active Runs bridge). */
export function setRoomRunObserver(observer: ((event: RoomRunLifecycleEvent) => void) | undefined): void {
  roomRunObserver = observer
}

function emitRoomRun(event: RoomRunLifecycleEvent): void {
  if (!roomRunObserver) return
  try {
    roomRunObserver(event)
  } catch {
    /* observers must never break a room turn */
  }
}

/** True while a room loop is active (used by scheduled prompts to avoid interrupting a turn). */
export function isRoomRunning(id: string): boolean {
  return runs.has(id) || Boolean(useRooms.getState().speakers[id])
}
const activeAccounts = new Set<string>()

export function getRoomBusyAccountKeys(): ReadonlySet<string> {
  return activeAccounts
}

export function isRoomMemberUnavailable(member: RoomMember): boolean {
  if (activeAccounts.has(turnLockKey(member)) || isAccountBusyInStore(member.accountId)) return true
  const state = useBotStore.getState()
  const account = state.accounts[member.accountId]
  if (account?.pending) return true
  const adapterStatus = adapterRegistry.get(member.platform)?.getStatus(member.accountId)
  if (adapterStatus === 'busy' || account?.status === 'busy') return true
  const adapterOffline = !adapterStatus || adapterStatus === 'offline' || adapterStatus === 'error'
  const storeOffline = !account || account.status === 'offline' || account.status === 'error'
  return adapterOffline && storeOffline
}
const roomById = (id: string) => useRooms.getState().rooms.find((r) => r.id === id)

const forwardedSpontaneousRefs = new Set<string>()

/** Upstream #204: append a bot-initiated message (not a room turn reply) to every room the bot belongs to. */
export function appendSpontaneousBotMessage(botId: string, text: string, refId?: string): void {
  const body = text.trim()
  if (!body) return
  const state = useRooms.getState()
  for (const room of state.rooms) {
    const member = room.members.find((m) => m.botId === botId)
    if (!member) continue
    // Per-room dedupe on the source message id (re-delivered events must not double-post).
    if (refId) {
      const key = `${room.id}|${botId}|${refId}`
      if (forwardedSpontaneousRefs.has(key) ||
        room.messages.some((m) => m.authorBotId === botId && m.sourceMessageId === refId)) continue
      forwardedSpontaneousRefs.add(key)
      if (forwardedSpontaneousRefs.size > 4000) {
        forwardedSpontaneousRefs.delete(forwardedSpontaneousRefs.values().next().value!)
      }
    }
    // Append only — never submitBrief() (which would stop an active run and re-trigger room turns).
    const post: RoomMessage = {
      id: createId('post'), author: member.name, authorBotId: botId, text: body,
      ...(refId ? { sourceMessageId: refId } : {}), createdAt: Date.now()
    }
    update(room.id, (r) => advanceRoomMemory({ ...r, messages: [...r.messages, post] }))
  }
}

export const roomRunFinished = (id: string) => runs.get(id)?.finished

export function roomSlackDestination(room: CollabRoom): SlackDestination | undefined {
  if (isGlobalAdmin(room)) return
  const binding = useRooms.getState().slackDestinations[room.slackParent ?? room.id]
  const active = runs.get(room.id)
  if (active) return active.slackDestination
  if (binding && room.slackChannel) return { ...binding, channel: room.slackChannel, thread: room.slackThread }
  return binding
}

/** Upstream #318: the project target of a room (external when it mirrors to Slack or another outside audience). */
export function roomProjectTarget(room: CollabRoom, destination?: SlackDestination) {
  const external = Boolean(
    room.slackChannel || destination || roomSlackDestination(room) || useRooms.getState().externalAudiences[room.id]
  )
  return { kind: 'room' as const, id: room.id, ...(external ? { external: true } : {}) }
}

export function isViewingRoom(id: string): boolean {
  const state = useBotStore.getState()
  if (state.selectedBotId !== id || state.settingsOpen || state.canvasOpen || state.liveRunsOpen || state.webSessionOpen) return false
  if (typeof document === 'undefined') return true
  if (document.visibilityState === 'hidden') return false
  if (typeof document.hasFocus === 'function' && !document.hasFocus()) return false
  return true
}

function countNewBotMessages(prev: readonly RoomMessage[], next: readonly RoomMessage[]): number {
  if (next.length <= prev.length) return 0
  return next.slice(prev.length).filter((message) =>
    !message.notice &&
    message.author !== 'Tool' &&
    !message.localOnly &&
    !isHumanRoomMessage(message) &&
    !message.author.startsWith('Slack ')
  ).length
}

function withRoomUnread(prev: CollabRoom, next: CollabRoom): CollabRoom {
  const added = countNewBotMessages(prev.messages, next.messages)
  if (added <= 0 || isViewingRoom(prev.id)) return next
  return { ...next, unread: (prev.unread ?? 0) + added }
}

function update(id: string, fn: (room: CollabRoom) => CollabRoom) {
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => (r.id === id ? withRoomUnread(r, fn(r)) : r))
  }))
}

export function markRoomRead(id: string) {
  const room = roomById(id)
  if (!room || !room.unread) return
  update(id, (r) => ({ ...r, unread: undefined }))
}

/** Clear unread only while the room is actually visible on screen. */
export function markRoomReadIfViewing(id: string) {
  if (!isViewingRoom(id)) return
  markRoomRead(id)
}

export function setRoomAvatar(id: string, avatar: string | undefined) {
  update(id, (r) => {
    const { avatar: _drop, ...rest } = r
    return avatar ? { ...rest, avatar } : rest
  })
}

export function setRoomCharacter(id: string, character: { shape?: string; color?: string }) {
  update(id, (r) => {
    const { avatar: _drop, ...rest } = r
    return {
      ...rest,
      avatarShape: character.shape ?? r.avatarShape,
      avatarColor: character.color ?? r.avatarColor
    }
  })
}

export function resetRoomAppearance(id: string) {
  update(id, (r) => {
    const { avatar: _a, avatarShape: _s, avatarColor: _c, ...rest } = r
    return rest
  })
}

/** GOXF GX-021: a member reply that says it made a file but came without one may get it from the platform's web page. */
function considerRoomWebFiles(roomId: string, member: RoomMember, post: RoomMessage, sessionId?: string) {
  if (post.localOnly) return
  const missing = (m: RoomMessage) => m.id === post.id && !m.media?.length
  considerCdpFallback(
    { platform: member.platform, accountId: member.accountId, sessionId, messageId: post.id,
      text: post.text, mediaCount: post.media?.length ?? 0, createdAt: post.createdAt ?? Date.now() },
    () => {
      const current = roomById(roomId)?.messages.find(missing)
      return current ? { text: current.text } : undefined
    },
    (media) => update(roomId, (room) => room.messages.some(missing) ? {
      ...room,
      messages: room.messages.map((m) => missing(m) ? {
        ...m, media, mediaSource: { accountId: member.accountId, platform: member.platform, agentId: member.agentId, sessionId }
      } : m)
    } : room)
  )
}

/** GOXF 谁在忙：本轮回复中 / 排队的其他成员（quietReply.ts）。 */
function busyNow(roomId: string, member: RoomMember) {
  const run = runs.get(roomId)
  if (!run) return []
  return busyMembers(member, run.batch ?? (run.speaker ? [run.speaker] : []), (run.queue ?? []).map((q) => q.member))
}

/** GOXF 静默：成员只回了 [[NO_REPLY]]——不发进群，游标照常前进，在本轮的消息下记「@X 没有补充」。 */
function markQuiet(id: string, member: RoomMember, reply: { sessionId?: string; hermesSessionKey?: string; contextFingerprint?: string }, routeMessageId: string) {
  const step: RouteStep = { botId: member.botId, name: member.name, seat: 'member', reason: 'quiet' }
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => r.id === id ? {
      ...r,
      messages: r.messages.map((m) => m.id === routeMessageId ? withRoute(m, step) : m),
      members: r.members.map((m) => m.botId === member.botId ? {
        ...m, cursor: reply.sessionId || reply.hermesSessionKey ? r.messages.length : 0,
        sessionId: reply.sessionId, hermesSessionKey: reply.hermesSessionKey, contextFingerprint: reply.contextFingerprint
      } : m)
    } : r),
    liveReplies: { ...s.liveReplies, [id]: undefined }
  }))
}

function recordHandoff(roomId: string, post: RoomMessage, botId: string) {
  update(roomId, (room) => {
    const target = room.messages.find((message) => message.id === post.id)
    if (!target || target.handoffBotIds?.includes(botId)) return room
    const handoffBotIds = [...(target.handoffBotIds ?? []), botId]
    const messages = room.messages.map((message) =>
      message.id === post.id ? { ...message, handoffBotIds } : message
    )
    // Upstream #238: the folded digest line notes the handoff too.
    let memory = room.memory
    const digestIndex = memory?.digest.findIndex((item) => item.messageId === post.id) ?? -1
    if (memory && digestIndex >= 0 && !/→ \d+ handoff/.test(memory.digest[digestIndex]!.text)) {
      const item = memory.digest[digestIndex]!
      const suffix = ` → ${handoffBotIds.length} handoff${handoffBotIds.length > 1 ? 's' : ''}`
      const digest = [...memory.digest]
      digest[digestIndex] = { ...item, text: `${item.text.slice(0, Math.max(0, 150 - suffix.length))}${suffix}` }
      memory = { ...memory, digest }
    }
    return { ...room, messages, ...(memory !== room.memory ? { memory } : {}) }
  })
}

/** GOXF #69: the room moved on, so its limit card folds its buttons away. */
function expireRoundCap(id: string) {
  capQueues.delete(id)
  const state = useRooms.getState()
  const cap = state.roundCaps?.[id]
  if (cap && !cap.expired) useRooms.setState((s) => ({ roundCaps: { ...s.roundCaps, [id]: { ...cap, expired: true } } }))
  if (state.roundLimitPauses[id]) useRooms.setState((s) => ({ roundLimitPauses: { ...s.roundLimitPauses, [id]: undefined } }))
}

/**
 * GOXF #75: pause the running round. The reply already being written is still taken in; nobody
 * new is sent anything until resumeRoom. Where the round stood (queue, workflow stage) stays as is.
 */
export function pauseRoom(id: string): boolean {
  const run = runs.get(id)
  if (!run || run.pause) return false
  bumpRelayGeneration(id, 'pause')
  let release!: () => void
  const promise = new Promise<void>((resolve) => { release = resolve })
  run.pause = { promise, release, at: Date.now(), posts: [] }
  const next = run.queue?.[0]?.member.name
  useRooms.setState((s) => ({ paused: { ...s.paused, [id]: { at: run.pause!.at, queued: 0, ...(next ? { next: [next] } : {}) } } }))
  return true
}

const PAUSED_NOTE = '已暂停，进度已保留。发「继续」接着做。'

function postNotice(id: string, text: string) {
  update(id, (r) => ({ ...r, messages: [...r.messages, { id: createId('post'), author: 'BotArk', notice: true, text, createdAt: Date.now() }] }))
}

/** GOXF #75: the 暂停 / 继续 buttons; leave the same gray line in the room as typing 「暂停」「继续」 does. */
export function pauseRoomByButton(id: string): boolean {
  if (!pauseRoom(id)) return false
  postNotice(id, PAUSED_NOTE)
  return true
}

export function resumeRoomByButton(id: string): boolean {
  if (!resumeRoom(id)) return false
  postNotice(id, '已继续。')
  return true
}

/** GOXF #75: carry on from where the round was paused; what was finished is not redone. */
export function resumeRoom(id: string): boolean {
  const run = runs.get(id)
  const pause = run?.pause
  if (!run || !pause) return false
  run.pause = undefined
  if (pause.posts.length) resumeNotes.set(id, resumeNote(pause.posts))
  useRooms.setState((s) => ({ paused: { ...s.paused, [id]: undefined } }))
  pause.release()
  return true
}

export const isRoomPaused = (id: string) => Boolean(runs.get(id)?.pause)

/** Told once to the next member asked after a resume. */
const resumeNotes = new Map<string, string>()

function resumeNote(posts: RoomMessage[]): string {
  return `群聊刚从暂停恢复。暂停期间用户发了这些消息：\n${posts.map((m) => `[${m.author}] ${m.text}`).join('\n')}`
}

/**
 * While held here the finished reply is in and nobody is writing: drop the speaker so the room no
 * longer reads as 「正在写」, and record who goes next for the strip.
 */
async function waitIfPaused(id: string, signal: AbortSignal, next?: string[]) {
  if (runs.get(id)?.pause) {
    useRooms.setState((s) => {
      const held = s.paused?.[id]
      return {
        speakers: { ...s.speakers, [id]: undefined },
        ...(held ? { paused: { ...s.paused, [id]: { ...held, ...(next?.length ? { next } : {}) } } } : {})
      }
    })
  }
  for (let pause = runs.get(id)?.pause; pause; pause = runs.get(id)?.pause) {
    await Promise.race([pause.promise, new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))])
    signal.throwIfAborted()
  }
}

/** GOXF #82: `keepRelay` only when a new round continues from a late reply or the limit card (not a person's stop). */
export function stopRoom(id: string, keepRelay = false) {
  if (!keepRelay) bumpRelayGeneration(id, 'stop')
  expireRoundCap(id)
  const run = runs.get(id)
  runs.delete(id)
  resumeNotes.delete(id)
  run?.pause?.release()
  if (run?.pause) useRooms.setState((s) => ({ paused: { ...s.paused, [id]: undefined } }))
  run?.controller.abort()
  run?.finish()
  if (run) emitRoomRun({ type: 'end', roomId: id })
  // Upstream #244: a stopped room never fires its queued paid turns. GOXF: a round continued from a late
  // reply / the limit card / the outbox (keepRelay) is not a stop, so its queued follow-ups stay live.
  if (!keepRelay) void useOutboxStore.getState().pauseRoom(id, 'room-stopped').catch(() => undefined)
  useRooms.setState((s) => ({
    speakers: { ...s.speakers, [id]: undefined },
    turnProgress: { ...s.turnProgress, [id]: undefined },
    liveTools: { ...s.liveTools, [id]: undefined }
  }))
}

function setError(id: string, error?: string) {
  useRooms.setState((s) => ({ errors: { ...s.errors, [id]: error } }))
}

function pauseRoomOutboxForRoundLimit(roomId: string): void {
  const outbox = useOutboxStore.getState()
  for (const queue of Object.values(outbox.queues)) {
    if (queue.target.kind !== 'room-member' || queue.target.roomId !== roomId || queue.items.length === 0) continue
    if (queue.paused && queue.paused.reason !== 'round-limit') continue
    void outbox.pause(queue.key, 'round-limit').catch(() => undefined)
  }
}

function setRoundLimitPause(id: string, pause?: RoomRoundLimitPause) {
  useRooms.setState((s) => ({ roundLimitPauses: { ...s.roundLimitPauses, [id]: pause } }))
}

/** Upstream #339: record a relay-cap pause, merged with one already recorded for the room. */
function mergeRoundLimitPause(id: string, next: RoomRoundLimitPause): RoomRoundLimitPause {
  const prev = useRooms.getState().roundLimitPauses[id]
  if (!prev) {
    setRoundLimitPause(id, next)
    return next
  }
  const seen = new Set<string>()
  const pending: RoomQueuedTurnRef[] = []
  for (const item of [...prev.pending, ...next.pending]) {
    const key = JSON.stringify([item.botId, item.triggerId, item.handoffId ?? null])
    if (seen.has(key)) continue
    seen.add(key)
    pending.push(item)
  }
  const pendingTool = next.pendingTool ?? prev.pendingTool
  const reason = next.reason ?? prev.reason
  const relayMemberBotIds = [...new Set([...(prev.relayMemberBotIds ?? []), ...(next.relayMemberBotIds ?? [])])]
  const limit =
    next.reason !== undefined
      ? next.limit
      : prev.reason && prev.reason !== 'round-limit'
        ? prev.limit
        : Math.max(prev.limit, next.limit)
  const merged: RoomRoundLimitPause = {
    limit,
    pending,
    ...(reason ? { reason } : {}),
    ...(relayMemberBotIds.length ? { relayMemberBotIds } : {}),
    ...(pendingTool ? { pendingTool } : {})
  }
  setRoundLimitPause(id, merged)
  return merged
}

function collectPendingMemberNames(roomId: string, pending: readonly RoomQueuedTurnRef[]): string[] {
  const room = roomById(roomId)
  const names: string[] = []
  const addName = (name?: string) => {
    if (name && !names.includes(name)) names.push(name)
  }
  for (const item of pending) {
    addName(room?.members.find((m) => m.botId === item.botId)?.name ?? item.botId)
  }
  for (const queue of Object.values(useOutboxStore.getState().queues)) {
    const target = queue.target
    if (target.kind !== 'room-member' || target.roomId !== roomId) continue
    if (!queue.items.some((item) => item.status !== 'sending')) continue
    addName(room?.members.find((m) => m.botId === target.memberBotId)?.name)
  }
  return names
}

function formatRoundLimitError(roomId: string, limit: number, pending: readonly RoomQueuedTurnRef[]): string {
  const names = collectPendingMemberNames(roomId, pending)
  const suffix = names.length ? `，待回复：${names.map((name) => '@' + name).join('、')}` : ''
  return `已达 ${limit} 轮上限${suffix}`
}

function formatRoomPauseError(roomId: string, pause: RoomRoundLimitPause): string {
  const reason = pause.reason ?? 'round-limit'
  if (reason === 'round-limit') return formatRoundLimitError(roomId, pause.limit, pause.pending)
  const room = roomById(roomId)
  const pendingNames = collectPendingMemberNames(roomId, pause.pending)
  const awaiting = pendingNames.length ? `，待回复：${pendingNames.map((name) => '@' + name).join('、')}` : ''
  if (reason === 'max-relay-hops') {
    return `已达接力上限（${pause.limit} 跳）${awaiting}`
  }
  if (reason === 'max-revisits') {
    const blockedNames = (pause.relayMemberBotIds ?? [])
      .map((botId) => room?.members.find((m) => m.botId === botId)?.name ?? botId)
      .map((name) => '@' + name)
      .join('、')
    return `单成员接力已达 ${pause.limit} 次上限（${blockedNames || '成员'}）${awaiting}`
  }
  const targetId = pause.relayMemberBotIds?.[0] ?? pause.pending[0]?.botId
  const targetName = targetId ? (room?.members.find((m) => m.botId === targetId)?.name ?? targetId) : ''
  const handoffId = pause.pending[0]?.handoffId
  const fromName = handoffId ? room?.messages.find((m) => m.id === handoffId)?.author : undefined
  return `已阻止立即回传接力（@${fromName || 'Bot'} → @${targetName || 'Bot'}）`
}

/**
 * GOXF: upstream #339 relay caps are off by default (the auto-chat limit card already stops long relays). A room
 * turns them on by holding any explicit cap; the inspector switch writes or clears them.
 */
export function relayCapsEnabled(room: Pick<CollabRoom, 'mode' | 'maxRelayHops' | 'maxRevisitsPerMember' | 'allowRelayReturn'>): boolean {
  return room.maxRelayHops !== undefined || room.maxRevisitsPerMember !== undefined || room.allowRelayReturn !== undefined
}

function relayCapsActive(room: CollabRoom): boolean {
  return room.mode === 'auto' && relayCapsEnabled(room)
}

/** GOXF: the inspector's 「接力防循环」 switch: on writes upstream's defaults, off clears the caps and the chain. */
export function setRoomRelayCapsEnabled(id: string, enabled: boolean) {
  update(id, (r) => {
    if (enabled) {
      const caps = resolveRoomRelayCaps(r)
      return { ...r, maxRelayHops: caps.maxRelayHops, maxRevisitsPerMember: caps.maxRevisitsPerMember, allowRelayReturn: caps.allowRelayReturn }
    }
    const next = { ...r }
    delete next.maxRelayHops
    delete next.maxRevisitsPerMember
    delete next.allowRelayReturn
    delete next.relayChain
    return next
  })
}

function clearRoomSpeaker(state: RoomState, id: string, memberName: string) {
  return state.speakers[id] === memberName ? { ...state.speakers, [id]: undefined } : state.speakers
}

export function renameRoom(id: string, title: string) {
  const trimmed = title.trim()
  if (!trimmed) return
  update(id, (r) => ({ ...r, title: trimmed }))
}

export function togglePinRoom(id: string) {
  update(id, (room) => ({ ...room, pinned: !room.pinned }))
}

export function updateRoomConfig(
  id: string,
  patch: Partial<Pick<CollabRoom, 'mode' | 'limit' | 'workflow' | 'relayHops' | 'routeMode' | 'hourlyCap' | 'dailyCap' | 'roundMinutes' | 'promptBudget' |
    'maxRelayHops' | 'maxRevisitsPerMember' | 'allowRelayReturn'>>
) {
  update(id, (r) => withRelayChainMode(withPromptBudget({
    ...r,
    // Upstream #339 relay caps (GOXF: writing any of them turns the caps on for the room).
    ...(patch.maxRelayHops !== undefined ? { maxRelayHops: clampMaxRelayHops(patch.maxRelayHops) } : {}),
    ...(patch.maxRevisitsPerMember !== undefined
      ? { maxRevisitsPerMember: clampMaxRevisitsPerMember(patch.maxRevisitsPerMember) }
      : {}),
    ...(patch.allowRelayReturn !== undefined
      ? { allowRelayReturn: normalizeAllowRelayReturn(patch.allowRelayReturn) }
      : {}),
    ...(patch.routeMode === 'simple' || patch.routeMode === 'score' ? { routeMode: patch.routeMode } : {}),
    ...('workflow' in patch ? { workflow: storedWorkflow(patch.workflow) } : {}),
    ...('relayHops' in patch ? { relayHops: clampRelayHops(patch.relayHops) } : {}),
    ...('hourlyCap' in patch ? { hourlyCap: normalizeHourlyCap(patch.hourlyCap) } : {}),
    ...('dailyCap' in patch ? { dailyCap: normalizeDailyCap(patch.dailyCap) } : {}),
    ...('roundMinutes' in patch ? { roundMinutes: normalizeRoundMinutes(patch.roundMinutes) } : {}),
    ...(patch.mode && !isGlobalAdmin(r) ? { mode: patch.mode, coordinatorId: undefined, adminScope: undefined } : {}),
    ...(patch.limit !== undefined
      ? { limit: Math.max(1, Math.min(MAX_ROOM_LIMIT, Math.round(patch.limit))) }
      : {})
  }, patch)))
}

/** Upstream #339: a manual room keeps no relay chain. */
function withRelayChainMode(room: CollabRoom): CollabRoom {
  if (room.mode !== 'manual' || room.relayChain === undefined) return room
  const next = { ...room }
  delete next.relayChain
  return next
}

/** Upstream #249: a room's prompt budget; the default preset clears the field. */
function withPromptBudget(room: CollabRoom, patch: Partial<Pick<CollabRoom, 'promptBudget'>>): CollabRoom {
  if (!('promptBudget' in patch)) return room
  const promptBudget = patch.promptBudget === undefined ? undefined : normalizeRoomPromptBudget(patch.promptBudget)
  if (promptBudget) return { ...room, promptBudget }
  const { promptBudget: _dropped, ...rest } = room
  return rest
}

/** GOXF: make one member this group chat's own administrator (only this room). */
export function setGroupAdministrator(id: string, botId: string) {
  const room = roomById(id)
  if (!room || isGlobalAdmin(room) || !room.members.some((m) => m.botId === botId)) return
  if (room.coordinatorId === botId) return
  stopRoom(id)
  update(id, (r) => ({ ...r, coordinatorId: botId, adminScope: 'room' }))
}

export function clearRoomTranscript(id: string) {
  stopRoom(id)
  setError(id, undefined)
  useRooms.setState((s) => ({ roundCaps: { ...s.roundCaps, [id]: undefined } }))
  update(id, (r) => ({
    ...r,
    messages: [],
    finalId: undefined,
    brief: '',
    topicStartId: undefined,
    // Upstream #238 drops the auto memory with the transcript; GOXF's state card and recorded decisions stay.
    memory: keepUserMemory(r.memory),
    relayChain: undefined,
    members: r.members.map((m) => ({ ...m, ...freshRoomSession(m.platform) }))
  }))
}

/** Upstream #238: the room memory's pinned notes. */
export function updateRoomMemoryNotes(id: string, notes: string) {
  update(id, (r) => {
    const base = r.memory ?? advanceRoomMemory(r).memory
    const memory = setRoomMemoryNotes(base, notes)
    return { ...r, memory }
  })
}

/** Upstream #238: rebuild the auto memory from the transcript (GOXF's state card and decisions are kept). */
export function resetRoomMemory(id: string) {
  update(id, (r) => rebuildRoomMemory(r))
}

export function deleteRoom(id: string) {
  stopRoom(id)
  const toRemove = new Set(
    useRooms
      .getState()
      .rooms.filter((r) => r.id === id || r.slackParent === id)
      .map((r) => r.id)
  )
  for (const rid of toRemove) stopRoom(rid)
  useRooms.setState((s) => ({
    rooms: s.rooms.filter((r) => !toRemove.has(r.id))
  }))
  const workspace = getBridge()?.workspace
  if (workspace) {
    // The IPC handler disposes the workspace scope alongside the deleted room.
    const dispose = { op: 'dispose' } as { op: 'dispose' } & Parameters<typeof workspace.manage>[1]
    for (const rid of toRemove) {
      void workspace.manage(rid, dispose).catch((error) => console.error('[room] workspace cleanup failed', error))
    }
  }
  const botState = useBotStore.getState()
  if (botState.selectedBotId && toRemove.has(botState.selectedBotId)) {
    const remainingRoom = useRooms.getState().rooms[0]?.id
    const firstBot = botState.bots[0]?.id ?? null
    botState.selectBot(remainingRoom ?? firstBot)
  }
}

export function addRoom(title: string, ids: string[], mode: CollabRoom['mode'], limit: number) {
  const { bots, accounts } = useBotStore.getState()
  const usedNames = new Set<string>()
  const members: RoomMember[] = [...new Set(ids)].map((id) => {
    const bot = bots.find((b) => b.id === id)
    const storeStatus = bot ? accounts[bot.activeAccountId]?.status : undefined
    const adapterStatus = bot
      ? adapterRegistry.get(bot.platformId)?.getStatus(bot.activeAccountId)
      : undefined
    if (!bot || (!isConnectedStatus(storeStatus) && !isConnectedStatus(adapterStatus))) {
      throw new Error('请选择已连接的 Bot')
    }
    if (!supportsCollabRooms(bot.platformId)) {
      throw new Error('Today Bot 暂不支持加入协作群聊')
    }
    const rawBase = bot.name?.trim() || accounts[bot.activeAccountId]?.displayName?.trim() || id
    let candidate = rawBase
    if (usedNames.has(normalizeMentionName(candidate))) {
      const handle = accounts[bot.activeAccountId]?.handle?.trim()
      if (handle && !usedNames.has(normalizeMentionName(`${rawBase} · ${handle}`))) {
        candidate = `${rawBase} · ${handle}`
      } else {
        let n = 2
        while (usedNames.has(normalizeMentionName(`${rawBase} (${n})`))) n++
        candidate = `${rawBase} (${n})`
      }
    }
    usedNames.add(normalizeMentionName(candidate))
    return {
      botId: id,
      platform: bot.platformId,
      accountId: bot.activeAccountId,
      name: candidate,
      agentId: bot.selectedAgentId,
      ...freshRoomSession(bot.platformId)
    }
  })
  if (members.length < 2) throw new Error('请至少选择 2 位成员')
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ROOM_LIMIT) throw new Error(`自动来回上限应为 1–${MAX_ROOM_LIMIT}`)
  const room: CollabRoom = {
    id: createId('room'),
    title: title.trim() || members.map((m) => m.name).join(' · '),
    members,
    messages: [],
    mode,
    limit,
    brief: '',
    createdAt: Date.now(),
    // GOXF #70: new rooms start on 简单派人; older rooms (no field) keep the score.
    routeMode: 'simple'
  }
  useRooms.setState((s) => ({ rooms: [...s.rooms, room] }))
  // GOXF #78: a new group binds the default project folder (user 2026-12-09: don't copy a member chat's source).
  void inheritWorkspace(room.id, [], { useDefault: true })
  return room
}

/** A group chat's administrator leaving the room turns the room back to plain relay. */
const dropAdmin = (r: CollabRoom, botId: string) =>
  r.coordinatorId === botId && !isGlobalAdmin(r) ? { coordinatorId: undefined, adminScope: undefined } : {}

/** GOXF #102：成员离群时也从所有人的可交给名单里去掉。 */
function withoutMember(r: CollabRoom, botId: string): CollabRoom {
  const members = r.members.filter((m) => m.botId !== botId)
  return { ...r, members, ...dropAdmin(r, botId), handoffAllow: normalizeHandoffAllow(r.handoffAllow, members) }
}

export function canBranchRoomById(roomId: string): boolean {
  const state = useRooms.getState()
  return canBranchRoom(state.rooms.find((r) => r.id === roomId), state)
}

/**
 * Creates an independent local room branched from `messageId` in `roomId` (#272).
 * Leaves the parent room untouched and never starts a turn in the new branch.
 */
export async function branchRoom(
  roomId: string,
  messageId: string,
  options: { title?: string } = {}
): Promise<CollabRoom | undefined> {
  const state = useRooms.getState()
  const parent = state.rooms.find((r) => r.id === roomId)
  if (!parent || !canBranchRoom(parent, state)) return undefined
  const title = options.title?.trim() || t('Branch of {room}', { room: parent.title })
  const branched = createBranchedRoom(parent, messageId, { title })
  if (!branched) return undefined
  // Upstream #318: persist even an explicit project opt-out before the branch can start a turn.
  if (projectsAvailable()) {
    try {
      await useProjects.getState().mutate({ op: 'branchRoom', parentId: parent.id, roomId: branched.id })
    } catch (error) {
      setError(roomId, error instanceof Error ? error.message : String(error))
      return undefined
    }
    if (!canBranchRoomById(roomId)) return undefined
  }
  useRooms.setState((s) => ({ rooms: [...s.rooms, branched] }))
  return branched
}

/** Resolves the live parent room for a branch, or `undefined` if unbranched or deleted. */
export function getBranchParentRoom(room: CollabRoom | undefined): CollabRoom | undefined {
  const parentId = room?.branchOrigin?.parentRoomId
  if (!parentId) return undefined
  return roomById(parentId)
}

/**
 * Posts a user-confirmed assistant conclusion from a branched room back into its
 * parent room as a user-attributed message. Appends to the transcript without
 * triggering any bot turn in either room.
 */
export function sendBranchConclusionToParent(
  branchRoomId: string,
  messageId: string
): SendBranchConclusionResult {
  const branch = roomById(branchRoomId)
  if (!branch?.branchOrigin?.parentRoomId) return { ok: false, reason: 'not-a-branch' }
  const parent = roomById(branch.branchOrigin.parentRoomId)
  if (!parent) return { ok: false, reason: 'parent-missing' }
  const built = buildBranchConclusionMessage(branch, messageId)
  if (!built.ok) return built
  update(parent.id, (r) =>
    advanceRoomMemory({ ...r, relayChain: undefined, messages: [...r.messages, built.message] })
  )
  return { ok: true, parentRoomId: parent.id, message: built.message }
}

export function removeMember(roomId: string, botId: string): { ok: boolean; error?: string } {
  const room = roomById(roomId)
  if (!room) return { ok: false, error: '未找到该群聊' }
  if (isGlobalAdmin(room)) return { ok: false, error: '管理员调度自动同步 Bot 列表' }
  if (!room.members.some((m) => m.botId === botId)) {
    return { ok: false, error: '该成员不在当前群聊中' }
  }
  if (room.members.length <= 1) {
    return { ok: false, error: '群聊至少需要保留一位成员' }
  }
  if (runs.has(roomId) || useRooms.getState().speakers[roomId]) {
    stopRoom(roomId)
  }
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) =>
      r.id === roomId ? withoutMember(r, botId) : r
    ),
    errors: { ...s.errors, [roomId]: undefined }
  }))
  return { ok: true }
}

/** Add a sidebar bot to an existing group chat (used by drag-and-drop). */
/** GOXF #84: 这位成员换人后还没标过「接手」的话，返回前任名字。 */
function takeoverTag(room: CollabRoom | undefined, botId: string): string | undefined {
  const t = room?.members.find((m) => m.botId === botId)?.takeover
  return t?.tag ? t.fromName : undefined
}
const takeoverTagged = (m: RoomMember, tagOf: string | undefined): Partial<RoomMember> =>
  tagOf && m.takeover ? { takeover: { ...m.takeover, tag: false } } : {}

/** GOXF #84 换人接手：保留座位，换一个 Bot。这一轮还在进行时不许换（先停下）。 */
export function rebindRoomMember(roomId: string, fromBotId: string, toBotId: string): { ok: boolean; error?: string } {
  const room = roomById(roomId)
  if (!room) return { ok: false, error: '未找到该群聊' }
  if (isGlobalAdmin(room)) return { ok: false, error: '管理员调度自动同步 Bot 列表' }
  if (runs.has(roomId) || useRooms.getState().speakers[roomId]) return { ok: false, error: '这一轮还在进行，先停下再换' }
  const { bots, accounts } = useBotStore.getState()
  const bot = bots.find((b) => b.id === toBotId)
  if (!bot) return { ok: false, error: '未找到该 Bot' }
  const storeStatus = accounts[bot.activeAccountId]?.status
  const adapterStatus = adapterRegistry.get(bot.platformId)?.getStatus(bot.activeAccountId)
  if (!isConnectedStatus(storeStatus) && !isConnectedStatus(adapterStatus)) return { ok: false, error: '请先连接该 Bot' }
  const result = rebindMember(room, fromBotId, {
    botId: bot.id, accountId: bot.activeAccountId, platform: bot.platformId, agentId: bot.selectedAgentId,
    name: bot.name?.trim() || accounts[bot.activeAccountId]?.displayName?.trim() || bot.id
  })
  if (!result.ok) return result
  update(roomId, () => result.room)
  return { ok: true }
}

export function addMemberToRoom(roomId: string, botId: string): { ok: boolean; error?: string } {
  const room = roomById(roomId)
  if (!room) return { ok: false, error: '未找到该群聊' }
  if (isGlobalAdmin(room)) return { ok: false, error: '管理员调度自动同步 Bot 列表' }
  if (room.members.some((m) => m.botId === botId)) {
    return { ok: false, error: '该 Bot 已在群聊中' }
  }
  const { bots, accounts } = useBotStore.getState()
  const bot = bots.find((b) => b.id === botId)
  if (!bot) return { ok: false, error: '未找到该 Bot' }
  if (!supportsCollabRooms(bot.platformId)) {
    return { ok: false, error: 'Today Bot 暂不支持加入协作群聊' }
  }
  const storeStatus = accounts[bot.activeAccountId]?.status
  const adapterStatus = adapterRegistry.get(bot.platformId)?.getStatus(bot.activeAccountId)
  if (!isConnectedStatus(storeStatus) && !isConnectedStatus(adapterStatus)) {
    return { ok: false, error: '请先连接该 Bot 再加入群聊' }
  }

  const usedNames = new Set(room.members.map((m) => normalizeMentionName(m.name)))
  const rawBase = bot.name?.trim() || accounts[bot.activeAccountId]?.displayName?.trim() || botId
  let name = rawBase
  if (usedNames.has(normalizeMentionName(name))) {
    const handle = accounts[bot.activeAccountId]?.handle?.trim()
    if (handle && !usedNames.has(normalizeMentionName(`${rawBase} · ${handle}`))) {
      name = `${rawBase} · ${handle}`
    } else {
      let n = 2
      while (usedNames.has(normalizeMentionName(`${rawBase} (${n})`))) n++
      name = `${rawBase} (${n})`
    }
  }

  if (runs.has(roomId) || useRooms.getState().speakers[roomId]) {
    stopRoom(roomId)
  }
  const member: RoomMember = {
    botId,
    platform: bot.platformId,
    accountId: bot.activeAccountId,
    name,
    agentId: bot.selectedAgentId,
    ...freshRoomSession(bot.platformId)
  }
  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, members: [...r.members, member] } : r)),
    errors: { ...s.errors, [roomId]: undefined }
  }))
  return { ok: true }
}

export function moveMemberToRoom(
  sourceRoomId: string,
  botId: string,
  targetRoomId: string
): { ok: boolean; error?: string } {
  if (sourceRoomId === targetRoomId) {
    return { ok: false, error: '目标群聊不能与当前群聊相同' }
  }
  const source = roomById(sourceRoomId)
  if (!source) return { ok: false, error: '未找到源群聊' }
  const target = roomById(targetRoomId)
  if (!target) return { ok: false, error: '未找到目标群聊' }
  if (isGlobalAdmin(source) || isGlobalAdmin(target)) return { ok: false, error: '管理员调度自动同步 Bot 列表' }
  const member = source.members.find((m) => m.botId === botId)
  if (!member) return { ok: false, error: '该成员不在当前群聊中' }
  if (!supportsCollabRooms(member.platform)) {
    return { ok: false, error: 'Today Bot 暂不支持加入协作群聊' }
  }
  if (source.members.length <= 1) {
    return { ok: false, error: '当前群聊至少需要保留一位成员' }
  }
  if (target.members.some((m) => m.botId === botId)) {
    return { ok: false, error: '目标群聊中已包含该 Bot' }
  }
  if (target.members.some((m) => normalizeMentionName(m.name) === normalizeMentionName(member.name))) {
    return { ok: false, error: `目标群聊中已存在同名成员「${member.name}」` }
  }

  if (runs.has(sourceRoomId) || useRooms.getState().speakers[sourceRoomId]) {
    stopRoom(sourceRoomId)
  }
  if (runs.has(targetRoomId) || useRooms.getState().speakers[targetRoomId]) {
    stopRoom(targetRoomId)
  }

  const movedMember: RoomMember = {
    ...member,
    ...freshRoomSession(member.platform)
  }

  useRooms.setState((s) => ({
    rooms: s.rooms.map((r) => {
      if (r.id === sourceRoomId) {
        return withoutMember(r, botId)
      }
      if (r.id === targetRoomId) {
        return { ...r, members: [...r.members, movedMember] }
      }
      return r
    }),
    errors: {
      ...s.errors,
      [sourceRoomId]: undefined,
      [targetRoomId]: undefined
    }
  }))
  return { ok: true }
}

export const NO_REPLY_ERROR = '已送达，但没有收到回复'
/** GOXF #67: the platform stopped on a placeholder (正在思考…); the reply never finished. */
export const UNFINISHED_REPLY_ERROR = '已送达，但回复没有写完（只收到「正在思考」之类的占位话）'

/** Upstream #128: prep steps (connect, new session, workspace) and the send itself are bounded so a hung call cannot stall the room. */
// Upstream #338: main's worst-case room chat prep is three Orca CLI calls (chat list 30s +
// `orchestration send --chat new` 60s + post-create chat list 30s = 120s);
// keep the renderer budget above that so it does not abandon a valid prep.
export const ROOM_PREP_TIMEOUT_MS = 180_000
export const ROOM_TURN_TIMEOUT_MS = SEND_HARD_TIMEOUT_MS
export const ROOM_PREDECESSOR_GRACE_MS = 3_000

/** GOXF: how long a group turn waits in silence for a reply once the member took the message. */
export const ROOM_REPLY_TIMEOUT_MS = 10 * 60_000
/** GOXF: Hark often works (browser, builds) for well over 10 minutes before its first message. */
export const HARK_ROOM_REPLY_TIMEOUT_MS = 30 * 60_000
/** GOXF: after a delivered turn went unanswered, a reply that still turns up is put in the group. */
const LATE_REPLY_WINDOW_MS = 20 * 60_000

/** GOXF: a turn that failed, and whether the member had already taken the message. */
export class RoomTurnError extends Error {
  /**
   * GOXF #66: failureKind.ts; app-made failures are 'app', never guessed from text.
   * GOXF #61: `uncertain` = it went out but the platform never confirmed it (roomDeliveryKind.ts).
   */
  constructor(message: string, readonly delivered: boolean, readonly kind: FailureKind = 'app', readonly uncertain = false) {
    super(message)
    this.name = 'RoomTurnError'
  }
}

export { roomFailureNotice }

/** A failed turn's delivery: a RoomTurnError says; anything else failed before the send. */
function turnDelivery(error: unknown): RoomDeliveryKind {
  if (!(error instanceof RoomTurnError)) return 'not-sent'
  return error.delivered ? 'received' : error.uncertain ? 'uncertain' : 'not-sent'
}

function failureRecord(member: Pick<RoomMember, 'botId' | 'name'>, error: string, turnError: unknown, noticeId: string) {
  const delivery = turnDelivery(turnError)
  // GOXF #66: errors thrown before sending (busy, left the room) are the app's own.
  const kind: FailureKind = turnError instanceof RoomTurnError ? turnError.kind : 'app'
  return {
    botId: member.botId, name: member.name, error, delivered: delivery === 'received',
    ...(delivery === 'uncertain' ? { uncertain: true } : {}), noticeId, kind
  }
}

/**
 * GOXF: a member took the message but the turn gave up waiting. If its reply
 * still arrives, post it in the group and clear the "no reply" marks, instead
 * of leaving a delivered message looking undelivered.
 */
function watchLateReply(
  roomId: string,
  member: RoomMember,
  adapter: NonNullable<ReturnType<typeof adapterRegistry.get>>,
  conversationId: string,
  triggerId: string,
  sentAt: number
) {
  const texts = new Map<string, string>()
  const widgets = createWidgetCollector()
  let settle: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    clearTimeout(expire)
    clearTimeout(settle)
    unsubscribe()
  }
  const post = () => {
    stop()
    const room = roomById(roomId)
    if (!room) return
    // GOXF 静默：迟到的 [[NO_REPLY]] 不发；夹带的标记去掉。
    const joined = stripQuietMarker(joinReplyParts([...texts.values()].filter((t) => !isTransientReply(t)), postedBodies(room.messages, member.botId)))
    const classified = joined.trim() ? classifyRoomReply(joined, member.botId, room.members, room) : undefined
    const text = classified?.text.trim()
    const named = classified?.kind === 'post' ? classified.botIds.filter((b) => b !== member.botId) : []
    // A late reply that is only cards still posts.
    if (widgets.empty && (!classified || (!text && !named.length))) return
    // GOXF #82: stopped / paused / new topic / limit since this turn was sent: post it, but hand nothing on.
    // GOXF #98：迟到的客套话同样折成一行、不派人。
    const lateTrigger = room.messages.find((m) => m.id === triggerId)
    const courtesy = widgets.empty && courtesyApplies({
      triggerFromBot: Boolean(lateTrigger?.authorBotId), triggerText: lateTrigger?.text ?? '',
      toCoordinator: Boolean(room.coordinatorId && room.coordinatorId !== member.botId)
    }) && isCourtesyReply(joined)
    const { targets, note } = relayTargets(roomId, sentAt, courtesy ? [] : named)
    const postId = createId('post')
    update(roomId, (r) => {
      if (classified?.kind === 'final') r = { ...r, finalId: postId }
      const trigger = r.messages.find((m) => m.id === triggerId)
      const failure = trigger?.failures?.find((f) => f.botId === member.botId)
      return {
        ...r,
        messages: [
          ...r.messages
            .filter((m) => !(failure?.noticeId && m.id === failure.noticeId))
            .map((m) => m.id === triggerId && m.failures
              ? { ...m, failures: m.failures.filter((f) => f.botId !== member.botId) }
              : m),
          {
            id: postId, author: member.name, authorBotId: member.botId, text: classified?.text ?? '', createdAt: Date.now(),
            ...(classified?.kind === 'final' ? { final: true } : {}),
            ...(courtesy ? { courtesy: true } : {}),
            ...(!courtesy && classified?.kind === 'post' && classified.blocked?.length ? { handoffBlocked: classified.blocked } : {}),
            ...(!courtesy && classified?.kind === 'post' && classified.capped?.length ? { handoffCapped: classified.capped } : {}),
            ...widgets.snapshot()
          },
          ...(note ? [{ id: createId('post'), author: 'BotArk', notice: true, text: note, createdAt: Date.now() }] : [])
        ]
      }
    })
    // The late reply's handoffs still go out, as if it had arrived in time.
    if (targets.length) continueWithLatePost(roomId, postId, targets)
  }
  const unsubscribe = adapter.onMessage((m) => {
    if (m.conversationId !== conversationId || m.accountId !== member.accountId) return
    widgets.add(m)
    if (!m.text.trim() && widgets.empty) return
    if (m.text.trim()) texts.set(m.id, m.text)
    clearTimeout(settle)
    settle = setTimeout(post, 3_000)
  })
  const expire = setTimeout(stop, LATE_REPLY_WINDOW_MS)
}

/** GOXF: Hark answered 403 forbidden for a member that already had a project. */
export function isHarkForbidden(member: Pick<RoomMember, 'platform' | 'sessionId'>, error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return member.platform === 'hark' && Boolean(member.sessionId) && /\bforbidden\b|\b403\b/i.test(message)
}

/** GOXF: hand a late reply's @/HANDOFF on — into the running round, or a new one started from that post. */
function continueWithLatePost(roomId: string, postId: string, targets: string[]) {
  const room = roomById(roomId)
  const post = room?.messages.find((m) => m.id === postId)
  if (!room || !post) return
  const members = targets.flatMap((botId) => room.members.filter((m) => m.botId === botId))
  if (!members.length) return
  const live = runs.get(roomId)
  if (live?.queue) {
    for (const member of members)
      if (!live.queue.some((q) => q.member.botId === member.botId)) live.queue.push({ member, trigger: post, handoff: post })
    return
  }
  void submitBrief(roomId, post.text, { author: post.author, messageId: post.id, continueFrom: members })
}

type RoomIncomingReply = Pick<IncomingMessage, 'text' | 'media' | 'agentId' | 'sessionId'>

/** Target member is busy or temporarily disconnected before send; safe to enqueue without double-sending. */
export class RoomMemberUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RoomMemberUnavailableError'
  }
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Aborted', 'AbortError')
}

function raceRoomAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortReason(signal))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortReason(signal))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      }
    )
  })
}

function boundedRoomStep<T>(promise: Promise<T>, signal: AbortSignal, ms: number, timeoutMessage: string): Promise<T> {
  return raceRoomAbort(
    withTimeout(promise, ms).catch((error) => {
      if (error instanceof SendTimeoutError) throw new RoomTurnError(timeoutMessage, false)
      throw error
    }),
    signal
  )
}

async function waitForPreviousTurn(previous: Promise<unknown>, signal: AbortSignal, graceMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await raceRoomAbort(
      Promise.race([
        previous.then(() => true, () => true),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), graceMs)
        })
      ]),
      signal
    )
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

function isAccountBusyInStore(accountId: string): boolean {
  const state = useBotStore.getState()
  if (state.activity[accountId]?.busy) return true
  return state.bots.some((b) => b.activeAccountId === accountId && state.typing[b.id])
}

type RoomTurnTimeouts = { prepMs: number; turnMs: number }
const DEFAULT_ROOM_TURN_TIMEOUTS: RoomTurnTimeouts = { prepMs: ROOM_PREP_TIMEOUT_MS, turnMs: ROOM_TURN_TIMEOUT_MS }

/** Upstream #89: the agent/session a Grok file link or picture belongs to, so its preview can be fetched. */
function roomMediaSource(incoming: RoomIncomingReply[], member: RoomMember, sessionId?: string): RoomMessage['mediaSource'] {
  const source = incoming.find((m) => m.media?.length || (member.platform === 'grok' && /grok(?:att|store|doc):\/\//i.test(m.text)))
  return source ? {
    accountId: member.accountId,
    platform: member.platform,
    agentId: source.agentId ?? member.agentId,
    sessionId: source.sessionId ?? sessionId
  } : undefined
}

async function memberReply(
  room: CollabRoom,
  member: RoomMember,
  trigger: RoomMessage,
  signal: AbortSignal,
  seat?: SeatTurn,
  stage?: WorkflowTurn,
  timeouts: RoomTurnTimeouts = DEFAULT_ROOM_TURN_TIMEOUTS,
  /** Upstream #244: told once the platform took the message (outbox ack / scheduled run). */
  hooks?: { onAccepted?: () => void }
) {
  signal.throwIfAborted()
  // GOXF #82: the room's generation when this turn went out; a late reply from an older one hands nothing on.
  const sentAt = relayGeneration(room.id)
  // GOXF: Hark may work 30 minutes before it answers; the hard cap stays above its reply wait.
  const turnMs = member.platform === 'hark' && timeouts.turnMs === ROOM_TURN_TIMEOUT_MS
    ? Math.max(timeouts.turnMs, HARK_ROOM_REPLY_TIMEOUT_MS + 2 * 60_000)
    : timeouts.turnMs
  const adapter = adapterRegistry.get(member.platform)
  const bot = useBotStore
    .getState()
    .bots.find((b) => b.id === member.botId && b.accountIds.includes(member.accountId))
  const lockKey = turnLockKey(member)
  if (!bot || !adapter) {
    throw new Error(`@${member.name} 正忙或已断开连接`)
  }
  if (activeAccounts.has(lockKey)) {
    throw new RoomMemberUnavailableError(`@${member.name} 正忙或已断开连接`)
  }
  let status = adapter.getStatus(member.accountId)
  if (status !== 'online' && status !== 'attention') {
    const staleBusy = status === 'busy' && !activeAccounts.has(lockKey) && !isAccountBusyInStore(member.accountId)
    if ((status !== 'busy' || staleBusy) && typeof adapter.connect === 'function') {
      try {
        const next = await boundedRoomStep(
          (async () => adapter.connect(member.accountId))(),
          signal,
          timeouts.prepMs,
          `@${member.name} 连接超时`
        )
        signal.throwIfAborted()
        status = next
        if (next === 'online' || next === 'attention') {
          useBotStore.getState().setAccountStatus?.(member.accountId, next)
        }
      } catch (err) {
        if (signal.aborted || err instanceof RoomTurnError) throw err
      }
    }
  }
  if ((status !== 'online' && status !== 'attention') || activeAccounts.has(lockKey)) {
    throw new RoomMemberUnavailableError(`@${member.name} 正忙或已断开连接`)
  }
  activeAccounts.add(lockKey)
  const conversationId = 'room-turn-' + createId('turn')
  let accepted = false
  let dispatched = false
  const replies = new Map<string, string>()
  const tools = new Map<string, MuseToolCall>()
  const media: MuseMediaPart[] = []
  const widgets = createWidgetCollector()
  const addTools = (list?: MuseToolCall[]) => {
    if (!list?.length) return
    for (const tool of list) tools.set(tool.id, tool)
    useRooms.setState((s) => ({ liveTools: { ...s.liveTools, [room.id]: [...tools.values()] } }))
  }
  const incoming = new Map<string, RoomIncomingReply>()
  let sessionId = member.sessionId
  const stopMessages = adapter.onMessage((m) => {
    if (m.conversationId !== conversationId || m.accountId !== member.accountId) return
    // Upstream #303: Live Runs sees the turn is still producing output (no text leaves here).
    emitRoomRun({ type: 'activity', roomId: room.id, botId: member.botId })
    if (m.text.trim() || m.media?.length) incoming.set(m.id, m)
    // Upstream #237: a reply that names its session fills one the turn did not have yet.
    if (m.sessionId && !sessionId) sessionId = m.sessionId
    if (m.text.trim()) replies.set(m.id, m.text)
    addTools(m.tools)
    widgets.add(m)
    for (const part of m.media ?? []) if (!media.some((x) => x.path === part.path)) media.push(part)
  })
  // Running tools arrive on the live deltas.
  const stopDeltas = typeof adapter.subscribe === 'function'
    ? adapter.subscribe((event) => {
      if (event.type === 'message_delta' && event.conversationId === conversationId && event.accountId === member.accountId) {
        emitRoomRun({ type: 'activity', roomId: room.id, botId: member.botId })
        addTools(event.tools)
        widgets.add(event)
      }
    })
    : undefined
  const stopLive = trackRoomTurn(room.id, adapter, member.accountId, conversationId, () => sessionId, member.botId)
  // Upstream #89: Grok streams its reply on the bridge, not as adapter deltas.
  const stopGrokLive = member.platform === 'grok'
    ? trackGrokRoomStream(room.id, member.accountId, conversationId, member.agentId, signal, member.botId)
    : undefined
  const unsubscribe = () => {
    stopMessages()
    stopDeltas?.()
    stopLive()
    stopGrokLive?.()
  }
  const hermesSessionKey = member.platform === 'hermes'
    ? member.hermesSessionKey || `${room.id}-${member.botId}` : undefined
  let requestedSessionId: string | undefined
  /** Upstream #318: this turn's prompt carried the project brief (a finished turn then leaves a short result). */
  let projectBriefed = false
  // Upstream #314: store the session Hermes accepted the turn into right away, so a turn that ends
  // without a completed reply (timeout, stop, stream failure, reload) still maps later
  // results from that session back to this member. A stopped turn, or a member whose
  // stored session changed since this turn began, is left untouched.
  const rememberAcceptedSession = (next?: string) => {
    if (!next || signal.aborted || next === sessionId) return
    // A different session than requested starts empty: re-seed full context next turn.
    const rotated = Boolean(requestedSessionId && next !== requestedSessionId)
    sessionId = next
    update(room.id, (r) => ({
      ...r,
      members: r.members.map((m) => m.botId === member.botId && m.sessionId === member.sessionId
        ? { ...m, sessionId: next, ...(rotated ? { cursor: 0, briefKey: undefined } : {}) }
        : m)
    }))
  }
  /**
   * The reply as received so far (GOXF shape: placeholders dropped, quiet marker, tools, files, cards).
   * Upstream #237: also used when the wait failed after the reply had already arrived, so a finished
   * turn is kept instead of being reported as a failure. Upstream #249: a reply from another session
   * than the one asked means the platform started a new one (`sessionRotated`).
   */
  const buildReply = (resolvedSessionId?: string) => {
    // GOXF #67: placeholder bubbles (正在思考… / Thinking…) are not the reply; a reply that is only placeholders is unfinished.
    const parts = [...replies.values()]
    const settled = parts.filter((part) => !isTransientReply(part))
    // Upstream #254: each bubble loses its protocol-only tags (<event-ref>, <Elicitation…>) before joining.
    const cleaned = settled.map(cleanRoomReplyText).filter((part) => part !== '')
    const received = [...incoming.values()]
    // Upstream #89 / #237: a Grok or Muse [FINAL] in its own last bubble still ends the round, keeping the bubbles before it.
    // Upstream #254: the last bubble that still has text once cleaned (a protocol-only bubble does not hide [FINAL]).
    let tail: string | undefined
    for (let idx = received.length - 1; idx >= 0 && tail === undefined; idx--) {
      const bubble = cleanRoomReplyText(received[idx]!.text)
      if (bubble) tail = bubble
    }
    // GOXF 合并气泡时会把 [FINAL] 提到整段开头；尾气泡单独带 [FINAL] 时它留在末尾，前面的气泡另行合并，
    // 这样贴出来是上游的「[FINAL]\n\n前文\n\n正文」，而不是「[FINAL] 前文…」。
    const tailFinal = (member.platform === 'grok' || member.platform === 'meta-muse') &&
      tail !== undefined && isFinal(tail) && cleaned.length > 1 && cleaned[cleaned.length - 1] === tail
    const posted = postedBodies(roomById(room.id)?.messages ?? [], member.botId)
    const head = tailFinal ? joinReplyParts(cleaned.slice(0, -1), posted) : ''
    const joined = tailFinal
      ? (head && !isFinal(head) ? `${head}\n\n${tail}` : joinReplyParts(cleaned, posted))
      : joinReplyParts(cleaned, posted)
    // GOXF 静默：整条只有 [[NO_REPLY]] 不算「没收到回复」；夹带的标记去掉后照常发。
    const quiet = isQuietReply(joined) && !media.length && widgets.empty
    const text = quiet ? QUIET_MARKER : stripQuietMarker(joined)
    if (!text && !media.length && widgets.empty) return { empty: true as const, unfinished: settled.length < parts.length }
    const rotated = requestedSessionId
      ? received.findLast((m) => m.sessionId && m.sessionId !== requestedSessionId)?.sessionId
      : undefined
    const finalSessionId = rotated || resolvedSessionId || sessionId
    const finalBubble = (member.platform === 'grok' || member.platform === 'meta-muse') &&
      tail && isFinal(tail) && !isFinal(text) && text.endsWith(tail) ? tail : undefined
    return {
      empty: false as const,
      reply: {
        text, quiet, finalBubble: quiet ? undefined : finalBubble, sessionId: finalSessionId, hermesSessionKey,
        sessionRotated: Boolean(requestedSessionId && finalSessionId && finalSessionId !== requestedSessionId),
        contextFingerprint: roomContextFingerprint(room, member.botId, finalSessionId ?? hermesSessionKey) || undefined,
        mediaSource: roomMediaSource(received, member, finalSessionId),
        tools: [...tools.values()], media, widgets: widgets.snapshot(),
        projectBriefed
      }
    }
  }
  const cancel = () => {
    // Gemini's adapter aborts this exact room request via the supplied signal.
    if (member.platform === 'gemini') return
    void cancelPlatformTurn({
      ...bot,
      activeAccountId: member.accountId,
      activeSessionId: sessionId,
      selectedAgentId: member.agentId
    }).catch(() => {})
  }
  try {
    if (!sessionId && member.platform === 'hark') {
      const res = await boundedRoomStep(
        (async () => getBridge()?.hark.rpc({
          accountId: member.accountId,
          op: 'createConversation',
          title: room.title
        }))(),
        signal,
        timeouts.prepMs,
        `@${member.name} 创建会话超时`
      )
      signal.throwIfAborted()
      if (!res?.ok) throw new Error(res?.message ?? 'Hark unavailable')
      sessionId = (res.data as { conversationId: string }).conversationId
    } else if (!sessionId && member.platform === 'meta-muse') {
      try {
        const started = await boundedRoomStep(
          (async () => getBridge()?.muse.startSession(member.accountId))(),
          signal,
          timeouts.prepMs,
          'Muse session start timed out'
        )
        sessionId = started?.sessionId ?? undefined
      } catch (err) {
        if (signal.aborted) throw err
        // Never brick the entire collaboration room if `session.start` fails or is unsupported
        // on a specific Muse VM: fall back to `chat.stream` allocating/returning `receipt.sessionId`.
        console.warn('[room] muse.startSession failed; falling back to chat.stream session allocation', err)
        sessionId = undefined
      }
    } else if (member.platform === 'orca') {
      // Upstream #338: Orca room turns go through the member's dedicated chat, never the
      // owner's Home chat: validate/repair the persisted chat id (main-side
      // rejects Home chats) or create a fresh dedicated chat on first turn.
      const res = await boundedRoomStep(
        (async () => getBridge()?.orca?.rpc({
          accountId: member.accountId,
          op: 'ensureRoomChat',
          ...(sessionId ? { chatId: sessionId } : {}),
          scope: room.id
        }))(),
        signal,
        timeouts.prepMs,
        `@${member.name} Orca 会话准备超时`
      )
      signal.throwIfAborted()
      if (!res?.ok) throw new Error(res?.message ?? 'Orca unavailable')
      const ensured = (res.data as { chatId?: unknown }).chatId
      if (typeof ensured !== 'string' || !ensured) throw new Error('Orca unavailable')
      sessionId = ensured
    }
    signal.throwIfAborted()
    // Upstream #338: a replaced session (new Orca chat, new Hark project…) starts empty: re-seed the full context.
    const sessionReplaced = Boolean(sessionId && sessionId !== member.sessionId)
    if (sessionReplaced)
      update(room.id, (r) => ({
        ...r,
        members: r.members.map((m) => (m.botId === member.botId
          ? { ...m, sessionId, cursor: 0, briefKey: undefined }
          : m))
      }))
    const keepMemberContext = Boolean(member.sessionId && !sessionReplaced) || Boolean(hermesSessionKey)
    const contextMember = keepMemberContext
      ? member
      : { ...member, sessionId, cursor: 0, briefKey: undefined }
    // GOXF 工作流：阶段提示词由 roomWorkflow.ts 给出，不走 turnPrompt，也不挂工具协议。
    let prompt = stage ? stage.prompt : turnPrompt(room, contextMember, trigger, seat)
    // GOXF #84 换人接手：新 Bot 第一次发言带交接包（只带一次）。
    const pack = handoffPack(room, member)
    if (pack) {
      prompt = `${pack}\n\n${prompt}`
      update(room.id, (r) => ({
        ...r,
        members: r.members.map((m) => (m.botId === member.botId && m.takeover ? { ...m, takeover: { ...m.takeover, pack: false } } : m))
      }))
    }
    // GOXF 群共享背景：只在指纹变了或会话新建/重置时整段注入（roomContext.ts）。
    prompt = withRoomContext(prompt, room, contextMember, sessionId ?? hermesSessionKey, refusesRoomFrame(member.platform))
    // GOXF #75: the first member asked after a resume hears what the person said meanwhile.
    const resumed = resumeNotes.get(room.id)
    if (resumed) {
      resumeNotes.delete(room.id)
      prompt = `${resumed}\n\n${prompt}`
    }
    // GOXF: the administrator (or the 总控 seat) sees what each teammate is doing, so it can summarise and reassign.
    if (!stage && (member.botId === room.coordinatorId || seat)) {
      const team = teamStatusBlock(snapshotMembers(room.members, member.botId))
      if (team) prompt += '\n\n' + team
    }
    // GOXF 谁在忙：Hark 走普通助手框架，不加。
    const busy = refusesRoomFrame(member.platform) ? '' : busyLine(busyNow(room.id, member))
    if (busy) prompt += '\n\n' + busy
    if (refusesRoomFrame(member.platform)) {
      // Hark refuses another app's tool protocol: upstream's plain-language frame (in turnPrompt)
      // plus the hardened workspace portal it can reach with its own web tools.
      // Upstream: a slow or failing workspace step never blocks the turn (bounded, falls back to no portal).
      const portal = await boundedRoomStep(
        openWorkspacePortal(room.id),
        signal,
        timeouts.prepMs,
        `@${member.name} 工作区准备超时`
      ).catch((err) => {
        if (signal.aborted) throw err
        return ''
      })
      if (portal) prompt += portal
    } else if (!stage) {
      const hub = getBridge()?.workspace
      // Upstream: bounded by prepMs and non-fatal — an unbound / unavailable workspace just adds no tools.
      const workspace = hub
        ? await boundedRoomStep(
            (async () => hub.manage(room.id, { op: 'status', botId: member.botId }))(),
            signal,
            timeouts.prepMs,
            `@${member.name} 工作区准备超时`
          ).catch((err) => {
            if (signal.aborted) throw err
            return undefined
          })
        : undefined
      // GOXF #78: names the source (folder or 「SSH：host:/root」) and its tools; nothing when unbound.
      prompt += toolProtocolBlock(workspace)
    }
    // GOXF #83 群文件：这位上次发言之后别人产出的文件——平台收得了作附件，收不了改发摘要（roomFiles.ts）。
    const roomFileList = stage ? [] : turnFiles(roomById(room.id) ?? room, member, trigger)
    const fileDelivery = roomFileList.length ? await deliverRoomFiles(member.platform, roomFileList) : undefined
    const fileBlock = fileDelivery ? fileDeliveryBlock(fileDelivery) : ''
    if (fileBlock) prompt += '\n\n' + fileBlock
    const outgoingFiles = [
      ...sendableAttachments(member.platform, stage ? stage.attachments : trigger.attachments),
      ...(fileDelivery?.attach.map((a) => a.attachment) ?? [])
    ]
    let filesNoted = false
    const noteFiles = () => {
      if (filesNoted || !fileDelivery) return
      filesNoted = true
      const notes = fileNotices(fileDelivery, member)
      if (notes.length) update(room.id, (r) => ({
        ...r,
        messages: [...r.messages, ...notes.map((n) => ({ id: createId('post'), author: 'BotArk', notice: true, fileNote: n.kind, text: n.text, createdAt: Date.now() }))]
      }))
    }
    signal.throwIfAborted()
    // Upstream #318: the room's attached project adds its brief (bounded by a quarter of the prompt budget).
    if (!stage && projectsAvailable()) {
      const projectBrief = await raceRoomAbort(
        projectBriefText(
          roomProjectTarget(room),
          projectAccessFor(member.platform, 'room'),
          { botId: member.botId, maxChars: Math.floor(resolveRoomPromptBudget(room.promptBudget).maxChars / 4) }
        ),
        signal
      )
      if (projectBrief) {
        prompt += '\n\n' + projectBrief
        projectBriefed = true
      }
      signal.throwIfAborted()
    }
    signal.addEventListener('abort', cancel, { once: true })
    dispatched = true
    requestedSessionId = sessionId
    const receipt = await withTimeout(new Promise<SendReceipt>((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason ?? new Error('Aborted'))
        return
      }
      const onAbort = () => {
        reject(signal.reason ?? new Error('Aborted'))
      }
      signal.addEventListener('abort', onAbort, { once: true })
      adapter
        .sendMessage({
          conversationId,
          sessionId,
          accountId: member.accountId,
          agentId: member.agentId,
          hermesSessionKey,
          workspaceScope: room.id,
          text: prompt,
          replyTimeoutMs: member.platform === 'hark' ? HARK_ROOM_REPLY_TIMEOUT_MS : ROOM_REPLY_TIMEOUT_MS,
          onAccepted: (acceptedSessionId?: string) => {
            if (!accepted) hooks?.onAccepted?.()
            accepted = true
            if (member.platform === 'hermes') rememberAcceptedSession(acceptedSessionId)
            noteFiles()
          },
          // GOXF: only the files this platform takes; the rest reach it by name in the prompt (#83: plus 群文件).
          ...(outgoingFiles.length ? { attachments: outgoingFiles } : {}),
          signal
        })
        .then(
          (res) => {
            if (!accepted) {
              accepted = true
              hooks?.onAccepted?.()
            }
            noteFiles()
            signal.removeEventListener('abort', onAbort)
            resolve(res)
          },
          (err) => {
            signal.removeEventListener('abort', onAbort)
            reject(err)
          }
        )
    }), turnMs)
    signal.throwIfAborted()
    const built = buildReply(receipt.sessionId || sessionId)
    if (built.empty) {
      watchLateReply(room.id, member, adapter, conversationId, trigger.id, sentAt)
      // Delivered either way: never resend, the platform may still be writing.
      throw new RoomTurnError(built.unfinished ? UNFINISHED_REPLY_ERROR : NO_REPLY_ERROR, true)
    }
    return built.reply
  } catch (error) {
    if (signal.aborted || error instanceof RoomTurnError || isSupersededTurnError(error)) throw error
    // Upstream #237: the reply was already in when the wait failed (e.g. Muse settling a finished turn late): keep it.
    if (dispatched) {
      const built = buildReply(sessionId)
      if (!built.empty) {
        if (error instanceof SendTimeoutError) cancel()
        return built.reply
      }
    }
    if (error instanceof SendTimeoutError) {
      if (dispatched) {
        cancel()
        watchLateReply(room.id, member, adapter, conversationId, trigger.id, sentAt)
      }
      throw new RoomTurnError(SEND_TIMEOUT_TEXT, accepted, 'app', !accepted && dispatched)
    }
    // An adapter's 'no-reply' means the platform took the message even when onAccepted never fired.
    const delivered = accepted || (error instanceof AdapterError && error.code === 'no-reply')
    // GOXF #61: sent but never confirmed (timed out, connection dropped) may still have arrived.
    const uncertain = !delivered && !signal.aborted && failedSendKind(error) === 'uncertain'
    // A message that may have arrived can still be answered: keep listening for it too.
    if (delivered || uncertain) watchLateReply(room.id, member, adapter, conversationId, trigger.id, sentAt)
    const kind: FailureKind = signal.aborted || looksLikeAbort(error) ? 'app' : failureKindOf(error)
    throw new RoomTurnError(turnErrorText(error, signal.aborted), delivered, kind, uncertain)
  } finally {
    unsubscribe()
    clearRoomLive(room.id, member.botId)
    useRooms.setState((s) => ({ liveTools: { ...s.liveTools, [room.id]: undefined } }))
    activeAccounts.delete(lockKey)
    signal.removeEventListener('abort', cancel)
  }
}

/** GOXF: drop messages and keep each member's read cursor on the same next message. */
export function removeMessages(id: string, drop: (message: RoomMessage, index: number) => boolean) {
  update(id, (r) => {
    const gone = r.messages.map(drop)
    const shift = (cursor: number) => cursor - gone.slice(0, cursor).filter(Boolean).length
    return {
      ...r,
      messages: r.messages.filter((_, i) => !gone[i]),
      members: r.members.map((m) => (m.cursor ? { ...m, cursor: shift(m.cursor) } : m)),
      finalId: r.finalId && r.messages.some((m, i) => gone[i] && m.id === r.finalId) ? undefined : r.finalId
    }
  })
}

/** GOXF 撤回: stop the round, take the message out, and give its text back to the composer. */
export function recallRoomMessage(id: string, messageId: string): RoomMessage | undefined {
  const message = roomById(id)?.messages.find((m) => m.id === messageId)
  if (!message || !isHumanRoomMessage(message)) return undefined
  stopRoom(id)
  setError(id)
  removeMessages(id, (m) => m.id === messageId)
  return message
}

/** GOXF 再发一次: post the same message again; the failed copy and its "no reply" notices go away. */
export function resendRoomMessage(id: string, messageId: string) {
  const room = roomById(id)
  const index = room?.messages.findIndex((m) => m.id === messageId) ?? -1
  const message = room?.messages[index]
  if (!room || !message) return
  const noticeIds = new Set((message.failures ?? []).flatMap((f) => f.noticeId ? [f.noticeId] : []))
  // Older failures carry no noticeId: match their notice by its text.
  const names = new Set((message.failures ?? []).filter((f) => !f.noticeId).map((f) => `${f.name} 本轮未取得回复。`))
  stopRoom(id)
  removeMessages(id, (m, i) => m.id === messageId ||
    (i > index && Boolean(m.notice) && (noticeIds.has(m.id) || names.has(m.text))))
  void submitBrief(id, message.text, {
    author: message.author,
    references: message.references ?? [],
    attachments: message.attachments ?? []
  })
}

function storedCoordinatorPick(value: unknown): CollabRoom['coordinatorPick'] {
  if (!value || typeof value !== 'object') return undefined
  const v = value as Record<string, unknown>
  const coordinatorId = typeof v.coordinatorId === 'string' && v.coordinatorId ? v.coordinatorId : undefined
  const backupId = typeof v.backupId === 'string' && v.backupId ? v.backupId : undefined
  return coordinatorId || backupId ? { ...(coordinatorId ? { coordinatorId } : {}), ...(backupId ? { backupId } : {}) } : undefined
}

/** GOXF: this room's 总控 / 备用总控 choice; empty = follow the global setting. */
export function setRoomCoordinatorPick(id: string, pick: { coordinatorId?: string; backupId?: string }) {
  update(id, (r) => ({ ...r, coordinatorPick: storedCoordinatorPick(pick) }))
}

function addRoute(roomId: string, messageId: string, step: RouteStep) {
  update(roomId, (r) => ({ ...r, messages: r.messages.map((m) => m.id === messageId ? withRoute(m, step) : m) }))
}

/** The seat's member in the room, joining it the first time it is needed. */
function takeSeat(roomId: string, seat: RoomMember): RoomMember {
  const room = roomById(roomId)
  const existing = room?.members.find((m) => m.botId === seat.botId)
  if (existing || !room) return existing ?? seat
  update(roomId, (r) => ({ ...r, members: [...r.members, seat] }))
  return seat
}

/** Who takes over after `member` failed: 总控 for a member, 备用 / best member for a seat. */
function seatTakeover(
  roomId: string, routing: SeatContext, item: RoomQueueItem, member: RoomMember, detail: string,
  text: string, failed: ReadonlySet<string>, auto: boolean, kind?: FailureKind
): { member: RoomMember; seat?: SeatTurn['seat']; step: RouteStep } | undefined {
  const { seats } = routing
  if (!item.seat) {
    const head = seats.coordinator && !failed.has(seats.coordinator.botId) ? seats.coordinator
      : seats.backup && !failed.has(seats.backup.botId) ? seats.backup : undefined
    if (!auto || !head || head.botId === member.botId) return undefined
    const seat = takeSeat(roomId, head)
    const kind = head === seats.coordinator ? 'coordinator' : 'backup'
    return { member: seat, seat: kind, step: { botId: seat.botId, name: seat.name, seat: kind, reason: 'member-failed', from: member.name } }
  }
  const after = nextSeat({
    failedSeat: item.seat, failed: member, detail, seats, text,
    profiles: routing.profiles, lastBotId: routing.lastBotId, tried: failed, kind
  })
  if (!after) return undefined
  const seat = after.step.seat === 'backup' ? takeSeat(roomId, after.member) : after.member
  return { member: seat, ...(after.step.seat === 'backup' ? { seat: 'backup' as const } : {}), step: { ...after.step, name: seat.name } }
}

/** GOXF 工作流挂钩：把发言、记失败、轮数上限交给 roomWorkflowRun.ts。 */
function workflowDeps(id: string, trigger: RoomMessage, signal: AbortSignal): WorkflowDeps {
  let turns = 0
  return {
    signal, trigger,
    waitIfPaused: (next) => (runs.get(id)?.pause ? waitIfPaused(id, signal, next.map((m) => m.name)) : undefined),
    room: () => roomById(id),
    isOnline: (m) => isConnectedStatus(useBotStore.getState().accounts?.[m.accountId]?.status),
    lockKey: turnLockKey,
    // GOXF #69: planned workflow steps (parallel / review / relay hops) are not bot-to-bot auto chat,
    // so they never count against the room's limit; WORKFLOW_SAFETY_STEPS only stops a runaway.
    claimTurn: (batch) => {
      if (turns + batch.length > WORKFLOW_SAFETY_STEPS) {
        setError(id, `工作流已跑了 ${turns} 步，已停下，待回复：${batch.map((m) => '@' + m.name).join('、')}`)
        return false
      }
      turns += batch.length
      const run = runs.get(id)
      if (run) run.batch = batch
      useRooms.setState((s) => ({
        speakers: { ...s.speakers, [id]: batch.map((m) => m.name).join('、') },
        turnProgress: { ...s.turnProgress, [id]: undefined }
      }))
      return true
    },
    ask: async (member, turn) => {
      const pendingKey = JSON.stringify([id, turnLockKey(member)])
      await pendingTurns.get(pendingKey)?.catch(() => {})
      signal.throwIfAborted()
      const current = roomById(id)
      const latest = current?.members.find((m) => m.botId === member.botId)
      if (!current || !latest) throw new Error(`@${member.name} 已不在群里`)
      const pending = memberReply(current, latest, trigger, signal, undefined, turn)
      pendingTurns.set(pendingKey, pending)
      try {
        return await pending
      } finally {
        if (pendingTurns.get(pendingKey) === pending) pendingTurns.delete(pendingKey)
      }
    },
    post: (member, reply, stage, final) => {
      const r = reply as Awaited<ReturnType<typeof memberReply>>
      const tagOf = takeoverTag(roomById(id), member.botId)
      const post: RoomMessage = {
        id: createId('post'), author: member.name, authorBotId: member.botId, text: r.text, stage,
        ...(tagOf ? { takeoverOf: tagOf } : {}),
        ...(final ? { final: true } : {}),
        ...(r.tools?.length ? { tools: r.tools } : {}),
        ...(r.media?.length ? { media: r.media } : {}),
        ...(r.mediaSource ? { mediaSource: r.mediaSource } : {}),
        ...r.widgets,
        createdAt: Date.now()
      }
      useRooms.setState((s) => ({
        rooms: s.rooms.map((room) => room.id === id ? withRoomUnread(room, {
          ...room,
          ...(final ? { finalId: post.id } : {}),
          messages: [...room.messages, post],
          members: room.members.map((m) => m.botId === member.botId ? {
            ...m, cursor: r.sessionId || r.hermesSessionKey ? room.messages.length + 1 : 0,
            sessionId: r.sessionId, hermesSessionKey: r.hermesSessionKey, ...takeoverTagged(m, tagOf)
          } : m)
        }) : room),
        liveReplies: { ...s.liveReplies, [id]: undefined }
      }))
      considerRoomWebFiles(id, member, post, r.sessionId)
    },
    fail: (member, error) => {
      if (signal.aborted) return
      const detail = error instanceof Error ? error.message : String(error)
      const notice: RoomMessage = {
        id: createId('post'), author: 'BotArk', notice: true, text: roomFailureNotice(member.name, turnDelivery(error)), createdAt: Date.now()
      }
      const failure = failureRecord(member, detail, error, notice.id)
      update(id, (r) => ({
        ...r,
        messages: [...r.messages.map((m) => m.id === trigger.id
          ? { ...m, failures: [...(m.failures ?? []).filter((f) => f.botId !== member.botId), failure] }
          : m), notice]
      }))
    },
    setError: (text) => setError(id, text),
    quiet: (member, reply) => markQuiet(id, member, reply as Awaited<ReturnType<typeof memberReply>>, trigger.id),
    notice: (text) => update(id, (r) => ({
      ...r, messages: [...r.messages, { id: createId('post'), author: 'BotArk', notice: true, text, createdAt: Date.now() }]
    }))
  }
}

/** Upstream #128: re-send the round's ask (to the member that failed, or the administrator). */
export function retryRoomBrief(id: string, botId?: string): Promise<void> {
  const room = roomById(id)
  if (!room) return Promise.resolve()
  const brief = room.brief.trim() || room.messages.findLast(isHumanRoomMessage)?.text.trim() || ''
  if (!brief) return Promise.resolve()
  const latestNotice = room.messages.findLast((m) => m.notice)
  const roomError = useRooms.getState().errors[id]
  const failedMember =
    (botId ? room.members.find((m) => m.botId === botId) : undefined) ??
    (latestNotice ? roomNoticeMember(latestNotice.text, room.members) : undefined) ??
    (roomError ? roomNoticeMember(roomError, room.members) : undefined)
  const target = room.coordinatorId
    ? room.members.find((m) => m.botId === room.coordinatorId)
    : failedMember
  if (target) {
    const state = useBotStore.getState()
    const account = state.accounts[target.accountId]
    if (account && (account.status === 'offline' || account.status === 'error') && !account.pending) {
      void state.connectAccount(account.id)
    }
  }
  if (!room.coordinatorId && failedMember) {
    return submitBrief(id, `@${failedMember.name} ${brief}`)
  }
  return submitBrief(id, brief)
}

export async function submitBrief(
  id: string,
  input: string,
  { author = 'User', messageId = createId('post'), references = [], attachments = [], carriedFiles = [], slackDestination, handoff, start = true, followUp = false, continueFrom, resumeQueue, budgetPass = 0, limitOverride, timeouts, scheduleId, onAccepted, tracked }: {
    author?: string
    messageId?: string
    references?: RoomReference[]
    attachments?: AttachmentMeta[]
    /** GOXF #83: files another group's handoff brings along (「一起带过去」). */
    carriedFiles?: CarriedFile[]
    slackDestination?: SlackDestination
    handoff?: RoomMessage['handoff']
    /** false: only post the requirement, nobody starts on it. */
    start?: boolean
    /** GOXF: typed while a round runs — goes to whoever is answering (or the administrator) next, without interrupting. */
    followUp?: boolean
    /** GOXF: the post is already in the room (a late reply); start a round with these members on it. */
    continueFrom?: RoomMember[]
    /** GOXF #69: resume exactly these queued turns (the members waiting when the limit card was shown); counting starts over. */
    resumeQueue?: RoomQueueItem[]
    /** GOXF #77: member turns allowed past 本群每天 / 单轮最长 (「放行这一次」 = 1). */
    budgetPass?: number
    /** Upstream #249 continueRoom: auto-chat turns allowed in this resumed round instead of the room's limit. */
    limitOverride?: number
    /** Upstream #128: test hooks for the prep / send / predecessor bounds. */
    timeouts?: { prepMs?: number; turnMs?: number; predecessorGraceMs?: number }
    /** Upstream #243: the scheduled prompt that posted this brief (shown as 「定时」). */
    scheduleId?: string
    /** Upstream #243: called once the brief is in the room and the round starts. */
    onAccepted?: () => void
    /** Upstream #244: an outbox delivery follows this member's turn (accepted / settled). */
    tracked?: { botId: string; onAccepted?: () => void; onSettled?: (outcome: DeliverOutcome) => void }
  } = {}
) {
  let trackedSettled = false
  const settleTracked = (outcome: DeliverOutcome) => {
    if (trackedSettled) return
    trackedSettled = true
    tracked?.onSettled?.(outcome)
  }
  reconcileRooms(id)
  const room = roomById(id)
  const text = input.trim() || (attachments.length ? attachmentOnlyText(attachments) : references.length ? '请查看随附资料。' : '')
  if (!room || !text) return
  const message: RoomMessage = {
    id: messageId, author, text, createdAt: Date.now(),
    ...(references.length ? { references } : {}),
    ...(attachments.length ? { attachments } : {}),
    ...(carriedFiles.length ? { carriedFiles } : {}),
    ...(handoff ? { handoff } : {}),
    ...(scheduleId ? { scheduleId } : {})
  }
  if (!start) {
    expireRoundCap(id)
    update(id, (r) => advanceRoomMemory({ ...r, brief: text, finalId: undefined, messages: [...r.messages, message] }))
    return
  }
  // GOXF #75: 「暂停」「继续」typed as the whole message control the round and reach no member.
  const running = runs.get(id)
  const control = author === 'User' && !attachments.length && !references.length && !continueFrom && !resumeQueue?.length ? parseChatControl(text) : undefined
  if (control === 'pause' || (control === 'resume' && running?.pause)) {
    const done = control === 'pause' ? pauseRoom(id) : resumeRoom(id)
    const note = control === 'pause'
      ? done ? PAUSED_NOTE : running?.pause ? '已经是暂停状态。发「继续」接着做。' : '现在没有进行中的任务，不用暂停。'
      : '已继续。'
    update(id, (r) => ({ ...r, messages: [...r.messages, message, { id: createId('post'), author: 'BotArk', notice: true, text: note, createdAt: Date.now() }] }))
    return
  }
  // GOXF #75: while paused, what the person types waits for the resume instead of stopping the round.
  if (running?.pause && !continueFrom) {
    running.pause.posts.push(message)
    const queued = running.pause.posts.length
    useRooms.setState((s) => {
      const held = s.paused?.[id]
      return held ? { paused: { ...s.paused, [id]: { ...held, queued } } } : {}
    })
    update(id, (r) => ({ ...r, messages: [...r.messages, message] }))
    return
  }
  const live = followUp ? runs.get(id) : undefined
  // An @ in the follow-up still starts a new round for the named members.
  const target = live?.queue && (room.members.find((m) => m.botId === room.coordinatorId) ??
    (mentions(text, room.members).length ? undefined : live.speaker))
  if (live?.queue && target) {
    update(id, (r) => advanceRoomMemory({ ...r, brief: text, finalId: undefined, messages: [...r.messages, message] }))
    const rest = live.queue.filter(({ member }) => member.botId !== target.botId)
    live.queue.splice(0, live.queue.length, { member: target, trigger: message }, ...rest)
    return
  }
  const continuing = Boolean(continueFrom || resumeQueue?.length)
  stopRoom(id, continuing)
  // Upstream #244: a new brief replaces what was queued for this room's members.
  if (!continuing) void useOutboxStore.getState().clearRoom(id).catch(() => undefined)
  setError(id)
  const controller = new AbortController()
  let finish!: () => void
  const finished = new Promise<void>((resolve) => { finish = resolve })
  const destination = slackDestination ?? roomSlackDestination(room)
  const run: RoomRun = { controller, finished, finish, slackDestination: destination }
  const signal = controller.signal
  runs.set(id, run)
  emitRoomRun({ type: 'start', roomId: id, phase: 'queued' })
  try {
    const existing = (continueFrom || resumeQueue?.length) && room.messages.find((m) => m.id === messageId)
    if (existing) update(id, (r) => ({ ...r, finalId: undefined }))
    // Upstream #339: a new human brief starts a fresh relay chain.
    else update(id, (r) => advanceRoomMemory({ ...r, brief: text, finalId: undefined, relayChain: undefined, messages: [...r.messages, message] }))
    const coordinator = room.members.find((m) => m.botId === room.coordinatorId)
    // GOXF 工作流：并行 / 评审 / 接力接管本轮（有管理员的群、续接迟到回复仍走原调度）。
    if (!existing && !coordinator && !isGlobalAdmin(room) && workflowOf(room) !== 'default') {
      if (!room.members.length) setError(id, '群聊没有可对话的成员')
      else {
        onAccepted?.()
        await runRoomWorkflow(workflowDeps(id, message, signal))
      }
      return
    }
    // GOXF「谁来答」: only for rooms without the older per-room / global administrator.
    const routing: SeatContext | undefined = existing || coordinator || isGlobalAdmin(room) ? undefined : seatContext(room)
    const routeId = message.id
    const initial: RoomMember[] = existing ? [...(continueFrom ?? [])] : coordinator ? [coordinator] : []
    let initialSeat: Pick<RoomQueueItem, 'seat' | 'why'> = {}
    if (routing) {
      const decision = decideRoute({
        text, references, members: room.members, profiles: routing.profiles, lastBotId: routing.lastBotId,
        auto: room.mode === 'auto', seats: routing.seats, simple: room.routeMode === 'simple'
      })
      if (decision.kind === 'members') {
        initial.push(...decision.members)
        if (decision.step) addRoute(id, routeId, decision.step)
      } else if (decision.kind === 'coordinator') {
        const seat = takeSeat(id, routing.seats.coordinator!)
        const step: RouteStep = { botId: seat.botId, name: seat.name, seat: 'coordinator', reason: decision.reason }
        initial.push(seat)
        initialSeat = { seat: 'coordinator', why: routeWhy(step) }
        addRoute(id, routeId, step)
      }
    }
    if (!initial.length && room.mode === 'auto') {
      const { accounts } = useBotStore.getState()
      const first = routing?.profiles[0]?.member
        ?? room.members.find((member) => isConnectedStatus(accounts[member.accountId]?.status))
        ?? room.members[0]
      if (first) initial.push(first)
    }
    const queue: RoomQueueItem[] = existing && resumeQueue?.length ? [...resumeQueue] :
      initial.map((member) => ({ member, trigger: existing || message, ...(existing ? { handoff: existing } : {}), ...initialSeat }))
    run.queue = queue
    if (room.members.length === 0) {
      setError(id, '群聊没有可对话的成员')
      return
    }
    if (!queue.length && room.mode === 'manual') {
      setError(
        id,
        `当前为「手动派人」模式，请用 @成员名 指定回复的成员（如 @${room.members[0]?.name ?? '成员'}）`
      )
      return
    }
    onAccepted?.()
    const failed = new Set<string>()
    const toolRecovery = new Set<string>()
    const isQueued = (botId: string) => queue.some(({ member }) => member.botId === botId)
    const freshRetried = new Set<string>()
    // Upstream #339: hand-backs blocked while others were still queued; they pause the room once the queue drains.
    const deferredRelayReturns: RoomQueuedTurnRef[] = []
    let reachedFinal = false
    const memoryCalls = new Map<string, number>()
    // GOXF #69: only bot-to-bot auto chat counts (a member @-ing / handing off to another, the 总控's follow-ups
    // after a failure). The person's message and a member continuing after its own tool result are free.
    let auto = 0
    // GOXF #77: 单轮最长 counts from here; 「放行这一次」 lets `pass` turns through the budget.
    const roundStart = Date.now()
    let pass = budgetPass
    useRooms.setState((s) => ({ roundUsage: { ...s.roundUsage, [id]: { startedAt: roundStart, sent: 0 } } }))
    for (let turn = 0; queue.length; turn++) {
      // Only await while paused: an extra await here would let a Stop slip in before the first send.
      if (runs.get(id)?.pause) await waitIfPaused(id, signal, queue[0] ? [queue[0].member.name] : undefined)
      if (!queue.length) break
      signal.throwIfAborted()
      const current = roomById(id)
      if (!current) break
      const counts = isAutoTurn(queue[0]!)
      if (turn >= RUN_SAFETY_TURNS) {
        setError(id, `本次已跑了 ${turn} 步，已停下，待回复：${queue.map(({ member }) => '@' + member.name).join('、')}`)
        break
      }
      const autoLimit = limitOverride ?? current.limit
      if (counts && auto >= autoLimit) {
        // GOXF #69: a card with 「继续 / 调高并继续」 instead of an error line.
        showRoundCap(id, current, queue, destination, undefined, autoLimit)
        break
      }
      const budget = dailyCapReached(current) ? 'daily' as const : roundMinutesReached(current, roundStart) ? 'minutes' as const : undefined
      if (budget && pass <= 0) {
        showRoundCap(id, current, queue, destination, budget)
        break
      }
      if (budget) pass--
      if (counts) auto++
      const next = queue.shift()!
      const member = current.members.find((m) => m.botId === next.member.botId)
      if (!member) continue
      const isCoordinator = member.botId === coordinator?.botId
      run.speaker = member
      if (next.handoff) recordHandoff(id, next.handoff, member.botId)
      const pendingKey = JSON.stringify([id, turnLockKey(member)])
      const relayCaps = relayCapsActive(current) ? resolveRoomRelayCaps(current) : undefined
      const relayHop = relayCaps ? Math.max(current.relayChain?.hops ?? 0, next.relayDepth ?? 0) : undefined
      emitRoomRun({ type: 'phase', roomId: id, phase: 'connecting', botId: member.botId })
      useRooms.setState((s) => ({
        speakers: { ...s.speakers, [id]: member.name },
        turnProgress: { ...s.turnProgress, [id]: {
          turn: auto,
          limit: limitOverride ?? current.limit,
          ...(relayCaps ? { relayHop, relayHopLimit: relayCaps.maxRelayHops } : {})
        } }
      }))
      const postId = createId('post')
      const seatTurn: SeatTurn | undefined = next.seat ? { seat: next.seat, why: next.why ?? '', profiles: routing?.about } : undefined
      let pending: ReturnType<typeof memberReply> | undefined
      let reply: Awaited<ReturnType<typeof memberReply>>
      const sentAt = Date.now()
      let claimedOutboxId: string | undefined
      let outboxItemSettled = false
      try {
        const previous = pendingTurns.get(pendingKey)
        if (previous) {
          const settled = await waitForPreviousTurn(
            previous,
            signal,
            timeouts?.predecessorGraceMs ?? ROOM_PREDECESSOR_GRACE_MS
          )
          if (!settled) {
            throw new RoomTurnError(`@${member.name} 上一轮仍未结束，请停止后重试`, false)
          }
        }
        signal.throwIfAborted()
        const active = roomById(id)
        if (!active) break
        const currentMember = active.members.find((m) => m.botId === member.botId)
        if (!currentMember) continue
        // Upstream #244: a follow-up folded in from the outbox is claimed right before it goes out.
        if (next.outboxItemId) {
          const claimed = await useOutboxStore.getState().claim(next.outboxItemId).catch(() => null)
          signal.throwIfAborted()
          if (!claimed) continue
          claimedOutboxId = next.outboxItemId
        }
        const onTurnAccepted = () => {
          if (claimedOutboxId && !outboxItemSettled) {
            outboxItemSettled = true
            const idToRelease = claimedOutboxId
            void useOutboxStore.getState().ack(idToRelease).catch(() => undefined)
            void useOutboxStore.getState().release(idToRelease, 'delivered').catch(() => undefined)
          }
          if (tracked?.botId === member.botId) tracked.onAccepted?.()
        }
        emitRoomRun({ type: 'phase', roomId: id, phase: 'streaming', botId: currentMember.botId })
        pending = memberReply(active, currentMember, next.trigger, signal, seatTurn, undefined, {
          prepMs: timeouts?.prepMs ?? ROOM_PREP_TIMEOUT_MS,
          turnMs: timeouts?.turnMs ?? ROOM_TURN_TIMEOUT_MS
        }, claimedOutboxId || (tracked?.botId === member.botId && tracked.onAccepted) ? { onAccepted: onTurnAccepted } : undefined)
        pendingTurns.set(pendingKey, pending)
        reply = await pending
        noteUsage(id, member.botId, { waitMs: Date.now() - sentAt })
      } catch (error) {
        if (signal.aborted) {
          if (claimedOutboxId && !outboxItemSettled) {
            outboxItemSettled = true
            await useOutboxStore.getState().release(claimedOutboxId, 'stopped', { reason: 'room-stopped' }).catch(() => undefined)
          }
          signal.throwIfAborted()
        }
        // Upstream #244: busy or disconnected before anything was sent: the turn waits in the outbox
        // (delivered once the member is free) instead of failing; nothing went out, so nothing is resent.
        if (error instanceof RoomMemberUnavailableError) {
          const isTracked = tracked?.botId === member.botId && !trackedSettled
          if (claimedOutboxId && !outboxItemSettled) {
            outboxItemSettled = true
            await useOutboxStore.getState().release(claimedOutboxId, 'requeue').catch(() => undefined)
          } else if (!next.outboxItemId && !isTracked) {
            // Budget left for it, counting this turn (GOXF #69 counts only bot-to-bot auto turns).
            const left = (limitOverride ?? current.limit) - auto + (isAutoTurn(next) ? 1 : 0)
            await enqueueDeferredRoomTurn(id, member, next, Math.max(0, left))
          }
          if (isTracked) settleTracked({ ok: false, accepted: false, error: error.message, failureKind: 'busy-offline' })
          emitRoomRun({ type: 'phase', roomId: id, phase: 'retrying', botId: member.botId })
          useRooms.setState((s) => ({
            speakers: clearRoomSpeaker(s, id, member.name),
            liveReplies: { ...s.liveReplies, [id]: undefined }
          }))
          continue
        }
        // Upstream #224 / #237: a newer send took this account's turn over; that is not a member failure.
        if (isSupersededTurnError(error)) {
          if (tracked?.botId === member.botId) settleTracked({ ok: false, accepted: true, failureKind: 'superseded' })
          useRooms.setState((s) => ({
            speakers: clearRoomSpeaker(s, id, member.name),
            liveReplies: { ...s.liveReplies, [id]: undefined }
          }))
          break
        }
        // GOXF: Hark refused this member's project (403 forbidden: deleted, archived or not
        // this account's). Start a fresh project and ask once more before reporting a failure.
        if (isHarkForbidden(member, error) && !freshRetried.has(member.botId)) {
          freshRetried.add(member.botId)
          update(id, (r) => ({ ...r, members: r.members.map((m) => m.botId === member.botId ? { ...m, ...freshRoomSession(m.platform) } : m) }))
          queue.unshift({ ...next, member: { ...member, ...freshRoomSession(member.platform) } })
          turn--
          if (isAutoTurn(next)) auto--
          continue
        }
        noteUsage(id, member.botId, 'failed')
        failed.add(member.botId)
        const detail = error instanceof Error ? error.message : String(error)
        const delivered = error instanceof RoomTurnError && error.delivered
        // GOXF #66: errors thrown before sending (busy, left the room) are the app's own.
        const kind: FailureKind = error instanceof RoomTurnError ? error.kind : 'app'
        // Upstream #244: report the outcome to the outbox, and hold the room's queued follow-ups after a real failure.
        const failureKind = classifyOutboxSendError(error)
        if (tracked?.botId === member.botId) settleTracked({ ok: false, accepted: delivered, error: detail, failureKind })
        if (failureKind !== 'busy-offline') {
          void useOutboxStore
            .getState()
            .pauseRoom(id, failureKind === 'auth' ? 'auth' : 'adapter-error', detail)
            .catch(() => undefined)
        }
        const notice: RoomMessage = {
          id: createId('post'), author: 'BotArk', notice: true,
          text: roomFailureNotice(member.name, turnDelivery(error)), createdAt: Date.now()
        }
        // GOXF: a human message shows who did not answer under itself, with 再发一次.
        if (isHumanRoomMessage(next.trigger)) {
          const failure = failureRecord(member, detail, error, notice.id)
          update(id, (r) => ({
            ...r,
            messages: r.messages.map((m) => m.id === next.trigger.id
              ? { ...m, failures: [...(m.failures ?? []).filter((f) => f.botId !== member.botId), failure] }
              : m)
          }))
        } else {
          // GOXF #66: 平台原文只进日志，群里只用白名单文字；应用自己的报错照原文。
          if (kind !== 'app') console.warn('[rooms] member turn failed', member.name, detail)
          setError(id, `@${member.name}：${kind === 'app' ? detail : FAILURE_LABEL[kind]}`)
        }
        // A delivered turn was read: move the cursor so the next turn does not resend the same history.
        const read = (delivered || detail === NO_REPLY_ERROR || detail === UNFINISHED_REPLY_ERROR) && member.sessionId
        update(id, (r) => ({
          ...r,
          messages: [...r.messages, notice],
          // Upstream #314 / #338: a session replaced or rotated during this turn starts empty, so it keeps cursor 0 (re-seeded next turn).
          members: read ? r.members.map((m) => m.botId === member.botId && m.sessionId === member.sessionId ? { ...m, cursor: r.messages.length + 1 } : m) : r.members
        }))
        // Upstream #128: the failed administrator also gets its notice; the round then stops with its error.
        if (isCoordinator) throw error
        if (coordinator && !isQueued(coordinator.botId)) queue.push({ member: coordinator, trigger: notice, relayDepth: 0 })
        else if (routing) {
          // GOXF「谁来答」: a stalled member goes to the 总控; a failed seat to the next seat.
          const takeover = seatTakeover(id, routing, next, member, detail, text, failed, room.mode === 'auto', kind)
          if (takeover && !isQueued(takeover.member.botId)) {
            addRoute(id, routeId, takeover.step)
            queue.unshift({ member: takeover.member, trigger: next.trigger, seat: takeover.seat, why: routeWhy(takeover.step) })
          } else if (!takeover && next.seat && !queue.length) {
            setError(id, `${next.seat === 'backup' ? '备用总控' : '总控'} @${member.name} ${FAILURE_LABEL[kind]}，没有匹配的成员接手，请 @ 一位成员`)
          }
        }
        continue
      } finally {
        if (pending && pendingTurns.get(pendingKey) === pending) pendingTurns.delete(pendingKey)
        if (claimedOutboxId && !outboxItemSettled) {
          outboxItemSettled = true
          await useOutboxStore.getState().release(claimedOutboxId, 'requeue').catch(() => undefined)
        }
      }
      if (tracked?.botId === member.botId) settleTracked({ ok: true, accepted: true })
      signal.throwIfAborted()
      // GOXF 静默：只回了 [[NO_REPLY]]，不发、不算失败，记在本轮「谁来答」那行。
      if (reply.quiet) {
        markQuiet(id, member, reply, routeId)
        continue
      }
      // GOXF #98：回给另一位成员的整条客套话——折成一行灰字，不派人、不进上下文、不计 #69 次数。
      const courtesyRoom = roomById(id)
      if (courtesyApplies({
        triggerFromBot: Boolean(next.trigger.authorBotId), triggerText: next.trigger.text,
        toCoordinator: Boolean(courtesyRoom?.coordinatorId && courtesyRoom.coordinatorId !== member.botId)
      }) && !reply.finalBubble && !reply.media.length && !hasWidgets(reply.widgets) &&
        !reply.tools.length && isCourtesyReply(reply.text)) {
        const courtesy: RoomMessage = {
          id: postId, author: member.name, authorBotId: member.botId, text: reply.text.trim(), courtesy: true, createdAt: Date.now()
        }
        useRooms.setState((s) => ({
          rooms: s.rooms.map((r) => r.id === id ? {
            ...r,
            messages: [...r.messages, courtesy],
            members: r.members.map((m) => m.botId === member.botId ? {
              ...m, cursor: reply.sessionId || reply.hermesSessionKey ? r.messages.length + 1 : 0,
              sessionId: reply.sessionId, hermesSessionKey: reply.hermesSessionKey, contextFingerprint: reply.contextFingerprint
            } : m)
          } : r),
          liveReplies: { ...s.liveReplies, [id]: undefined }
        }))
        continue
      }
      const latest = roomById(id)
      if (!latest) break
      // Use the roster from the prompt to resolve names, then deliver by current bot ID.
      // Upstream #254: only slice by finalBubble when it is verifiably the tail of reply.text.
      const finalBubble = reply.finalBubble && reply.text.endsWith(reply.finalBubble)
        ? reply.finalBubble : undefined
      const classified = classifyRoomReply(finalBubble ?? reply.text, member.botId, current.members, latest, reply.media.length > 0 || hasWidgets(reply.widgets), Boolean(next.seat))
      const currentMembers = new Map(latest.members.map((m) => [m.botId, m]))
      const targets = classified.kind === 'post' ? classified.botIds : []
      const done = classified.kind === 'final'
      const toolRequest = classified.kind === 'tool'
      const postText = finalBubble
        ? [done ? '[FINAL]' : '', reply.text.slice(0, -finalBubble.length).trimEnd(),
            done ? stripFinalPrefix(classified.text) : classified.text].filter(Boolean).join('\n\n')
        : classified.text
      const tagOf = toolRequest ? undefined : takeoverTag(latest, member.botId)
      const post: RoomMessage = {
        id: postId,
        author: member.name,
        authorBotId: member.botId,
        ...(tagOf ? { takeoverOf: tagOf } : {}),
        ...(done ? { final: true } : {}),
        // Upstream #237: a reply that is only files stays out of text-only mirrors too.
        ...(toolRequest || (reply.media.length && !stripFinalPrefix(postText).trim()) ? { localOnly: true } : {}),
        text: postText,
        ...(reply.tools.length ? { tools: reply.tools } : {}),
        ...(reply.media.length ? { media: reply.media } : {}),
        ...(reply.mediaSource ? { mediaSource: reply.mediaSource } : {}),
        ...(classified.kind === 'post' && classified.blocked?.length ? { handoffBlocked: classified.blocked } : {}),
        ...(classified.kind === 'post' && classified.capped?.length ? { handoffCapped: classified.capped } : {}),
        ...reply.widgets,
        createdAt: Date.now()
      }
      const appendPost = Boolean(post.text || targets.length || reply.media.length || hasWidgets(reply.widgets))
      const hasSession = Boolean(reply.sessionId || reply.hermesSessionKey)
      // Upstream #249: a rotated / recreated platform session starts empty, so the next turn re-seeds the
      // full frame, brief and room memory instead of only what is new.
      const cursor = reply.sessionRotated ? 0 : hasSession ? latest.messages.length + Number(appendPost) : 0
      const briefKey = hasSession && !reply.sessionRotated ? roomBriefKey(latest) : undefined
      const storedMember = currentMembers.get(member.botId)
      const members = storedMember && (storedMember.cursor !== cursor || storedMember.sessionId !== reply.sessionId ||
        storedMember.hermesSessionKey !== reply.hermesSessionKey || storedMember.contextFingerprint !== reply.contextFingerprint ||
        storedMember.briefKey !== briefKey || (tagOf && appendPost))
        ? latest.members.map((m) => m === storedMember ? {
          ...m, cursor, briefKey, sessionId: reply.sessionId, hermesSessionKey: reply.hermesSessionKey,
          contextFingerprint: reply.sessionRotated ? undefined : reply.contextFingerprint,
          ...takeoverTagged(m, appendPost ? tagOf : undefined)
        } : m)
        : latest.members
      // Upstream #339: count this turn in the relay chain (GOXF: only in rooms that turned the caps on).
      const isCoordinatorReport = Boolean(
        latest.coordinatorId &&
        member.botId === latest.coordinatorId &&
        next.handoff?.authorBotId &&
        next.handoff.authorBotId !== latest.coordinatorId
      )
      const relayChain = relayCapsActive(latest)
        ? recordRelayTurn(latest.relayChain, {
            botId: member.botId,
            depth: next.relayDepth ?? 0,
            isCoordinatorReport,
            isToolContinuation: Boolean(next.toolContinuation)
          })
        : undefined
      useRooms.setState((s) => ({
        rooms: s.rooms.map((r) => r.id === id ? withRoomUnread(r, advanceRoomMemory({
          ...r,
          finalId: done ? post.id : undefined,
          messages: appendPost ? [...r.messages, post] : r.messages,
          members,
          ...(relayChain ? { relayChain } : {})
        })) : r),
        speakers: clearRoomSpeaker(s, id, member.name),
        liveReplies: { ...s.liveReplies, [id]: undefined }
      }))
      if (appendPost) considerRoomWebFiles(id, member, post, reply.sessionId)
      // Upstream #318: a finished turn that used the project leaves a short result for other attached sessions.
      if (!toolRequest && reply.projectBriefed && !roomProjectTarget(latest, destination).external) {
        collectProjectResult({
          target: { kind: 'room', id },
          botId: member.botId,
          botName: member.name,
          sourceName: latest.title,
          text: postText
        })
      }
      // A follow-up typed during this turn still gets its answer.
      if (done) reachedFinal = true
      if (done && !queue.some(({ trigger }) => isHumanRoomMessage(trigger))) break
      // GOXF 群记忆：room_memory.* 在本地查，不弹批准、不占轮数，结果只回给这位成员。
      const memoryTool = toolRequest ? (() => { try { return requestedTool(post.text) } catch { return undefined } })() : undefined
      if (memoryTool && isRoomMemoryTool(memoryTool.name)) {
        const used = (memoryCalls.get(member.botId) ?? 0) + 1
        memoryCalls.set(member.botId, used)
        let resultText: string
        let hitCount: number | undefined
        try {
          if (used > MEMORY_CALLS_PER_TURN) {
            resultText = `本轮查询次数已用完（每轮最多 ${MEMORY_CALLS_PER_TURN} 次），请用已有信息继续。`
          } else {
            const found = runRoomMemoryQuery(latest, memoryTool.name, memoryTool.args)
            resultText = found.text
            hitCount = found.count
          }
        } catch (error) {
          resultText = `群记忆查询失败：${error instanceof Error ? error.message : String(error)}`
        }
        signal.throwIfAborted()
        const result: RoomMessage = {
          id: createId('post'), author: 'Tool', text: resultText, createdAt: Date.now(),
          localOnly: true, privateTo: member.botId,
          references: [{ label: 'Requested tool', text: memoryCallLabel(member, memoryTool.name, memoryTool.args, hitCount) }]
        }
        update(id, (r) => ({ ...r, messages: [...r.messages, result] }))
        queue.unshift({ member, trigger: result, relayDepth: next.relayDepth ?? 0, toolContinuation: true })
        continue
      }
      if (toolRequest) {
        let resultText: string
        let toolFailed = false
        let requestedToolName: string | undefined
        try {
          signal.throwIfAborted()
          const tool = requestedTool(post.text)
          if (!tool) throw new Error('无效的工具请求')
          requestedToolName = tool.name
          if (turn + 1 >= RUN_SAFETY_TURNS) {
            setError(id, `本次已跑了 ${turn + 1} 步，工具 ${tool.name} 尚未执行。`)
            break
          }
          const bridge = getBridge()?.workspace
          if (!bridge) throw new Error('工作区不可用')
          emitRoomRun({
            type: 'phase',
            roomId: id,
            phase: 'waiting_tool',
            botId: member.botId,
            summary: SAFE_ROOM_TOOL_NAME_RE.test(tool.name) ? `Tool: ${tool.name}` : 'Running tool'
          })
          const recipient = roomRecipient(latest, destination ? `Slack ${destination.channel}` : undefined)
          // Upstream #347: a room mirrored to an outside audience never uses auto-approval rules.
          resultText = await bridge.run(id, tool.name, tool.args, recipient, {
            botId: member.botId,
            accountId: member.accountId,
            ...(roomProjectTarget(latest, destination).external ? { external: true } : {})
          })
        } catch (error) {
          signal.throwIfAborted()
          const toolError = `工具请求失败：${error instanceof Error ? error.message : String(error)}`
          resultText = destination && requestedToolName ? '工具请求失败。请使用已有信息继续。' : toolError
          toolFailed = true
          setError(id, `@${member.name}：${toolError}`)
        }
        signal.throwIfAborted()
        const result: RoomMessage = {
          id: createId('post'), author: 'Tool', text: resultText, createdAt: Date.now(),
          ...(toolFailed ? { localOnly: true } : {}),
          ...(!toolFailed && requestedToolName ? { references: [{ label: 'Requested tool', text: requestedToolName }] } : {})
        }
        update(id, (r) => advanceRoomMemory({
          ...r,
          messages: [...r.messages, result]
        }))
        const depth = next.relayDepth ?? 0
        if (!toolFailed) {
          queue.unshift({ member, trigger: result, relayDepth: depth, toolContinuation: true })
        } else if (coordinator && !isCoordinator) {
          if (!isQueued(coordinator.botId)) queue.push({ member: coordinator, trigger: result, relayDepth: 0 })
        } else if (!queue.length && turn + 1 < RUN_SAFETY_TURNS && !toolRecovery.has(member.botId)) {
          toolRecovery.add(member.botId)
          queue.push({ member, trigger: result, relayDepth: depth, toolContinuation: true })
        }
        continue
      }
      const candidateTargets = targets.filter((botId) => currentMembers.has(botId) && botId !== member.botId && !failed.has(botId))
      let allowedTargets = candidateTargets
      let nextDepth = (next.relayDepth ?? 0) + 1
      const relayRoom = roomById(id) ?? latest
      // Upstream #339 relay caps (GOXF: opt-in per room; the #69 limit card stays the default stop).
      if (candidateTargets.length > 0 && relayCapsActive(relayRoom)) {
        const evaluation = evaluateRelayHandoff({
          room: relayRoom,
          speakerBotId: member.botId,
          speakerDepth: next.relayDepth ?? 0,
          ...(next.handoff?.authorBotId ? { invokedByBotId: next.handoff.authorBotId } : {}),
          targetBotIds: candidateTargets
        })
        if (evaluation.pauseReason) {
          const targetRefs: RoomQueuedTurnRef[] = candidateTargets.map((botId) => ({
            botId, triggerId: post.id, handoffId: post.id
          }))
          const mergedPause = mergeRoundLimitPause(id, {
            limit: evaluation.pauseLimit!,
            reason: evaluation.pauseReason,
            relayMemberBotIds: evaluation.blockedBotIds,
            pending: [...targetRefs, ...snapshotQueue(queue)]
          })
          pauseRoomOutboxForRoundLimit(id)
          setError(id, formatRoomPauseError(id, mergedPause))
          break
        }
        if (evaluation.blockedBotIds.length > 0) {
          const targetRefs: RoomQueuedTurnRef[] = evaluation.blockedBotIds.map((botId) => ({
            botId, triggerId: post.id, handoffId: post.id
          }))
          if (evaluation.allowedBotIds.length === 0 && queue.length === 0) {
            const mergedPause = mergeRoundLimitPause(id, {
              limit: 1,
              reason: 'relay-return',
              relayMemberBotIds: evaluation.blockedBotIds,
              pending: targetRefs
            })
            pauseRoomOutboxForRoundLimit(id)
            setError(id, formatRoomPauseError(id, mergedPause))
            break
          }
          // Other members are still queued: record the blocked hand-back so it surfaces once the queue drains.
          deferredRelayReturns.push(...targetRefs)
        }
        allowedTargets = evaluation.allowedBotIds
        nextDepth = evaluation.nextDepth
      }
      for (const botId of allowedTargets) {
        const target = currentMembers.get(botId)
        if (!target) continue
        const queued = queue.find(({ member }) => member.botId === botId)
        if (queued) {
          queued.trigger = post
          queued.handoff = post
          queued.relayDepth = nextDepth
        } else {
          queue.push({ member: target, trigger: post, handoff: post, relayDepth: nextDepth })
        }
      }
    }
    if (
      deferredRelayReturns.length > 0 &&
      queue.length === 0 &&
      !reachedFinal &&
      !signal.aborted &&
      !useRooms.getState().roundLimitPauses[id] &&
      !(useRooms.getState().roundCaps[id] && !useRooms.getState().roundCaps[id]?.expired) &&
      !useRooms.getState().errors[id]
    ) {
      const mergedPause = mergeRoundLimitPause(id, {
        limit: 1,
        reason: 'relay-return',
        relayMemberBotIds: [...new Set(deferredRelayReturns.map((r) => r.botId))],
        pending: deferredRelayReturns
      })
      pauseRoomOutboxForRoundLimit(id)
      setError(id, formatRoomPauseError(id, mergedPause))
    }
  } catch (e) {
    if (!signal.aborted) setError(id, turnErrorText(e, false))
  } finally {
    if (runs.get(id) === run) {
      runs.delete(id)
      emitRoomRun({ type: 'end', roomId: id })
      resumeNotes.delete(id)
      useRooms.setState((s) => ({
        paused: { ...s.paused, [id]: undefined },
        speakers: { ...s.speakers, [id]: undefined },
        turnProgress: { ...s.turnProgress, [id]: undefined },
        liveTools: { ...s.liveTools, [id]: undefined }
      }))
    }
    finish()
  }
}
