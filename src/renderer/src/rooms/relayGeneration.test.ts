import { afterEach, describe, expect, it, vi } from 'vitest'
import { adapterRegistry } from '@adapters/registry'
import type { IncomingMessage, OutgoingMessage, PlatformAdapter, SendReceipt } from '@adapters/types'
import type { Bot } from '@/types'
import { useBotStore } from '@/store/botStore'
import type { CollabRoom } from './model'
import {
  bumpRelayGeneration, isRelayStale, RELAY_DROPPED_NOTE, relayGeneration, relayTargets, resetRelayGenerations
} from './relayGeneration'
import { startNewTopic } from './roomContextStore'
import { pauseRoomByButton, resumeRoomByButton, stopRoom, submitBrief, useRooms } from './roomStore'

describe('relayGeneration (pure)', () => {
  afterEach(() => resetRelayGenerations())

  it('starts at 0 per room and bumps only that room', () => {
    expect(relayGeneration('a')).toBe(0)
    expect(bumpRelayGeneration('a', 'stop')).toBe(1)
    expect(relayGeneration('a')).toBe(1)
    expect(relayGeneration('b')).toBe(0)
  })

  it('stop then a late reply with @B: B is not sent anything, with a note', () => {
    const sentAt = relayGeneration('r')
    bumpRelayGeneration('r', 'stop')
    expect(isRelayStale('r', sentAt)).toBe(true)
    expect(relayTargets('r', sentAt, ['B'])).toEqual({ targets: [], note: RELAY_DROPPED_NOTE })
  })

  it('pause → resume, then a turn sent after the resume hands on to @B', () => {
    bumpRelayGeneration('r', 'pause')
    const sentAt = relayGeneration('r') // resume does not bump; the next turn records this
    expect(relayTargets('r', sentAt, ['B'])).toEqual({ targets: ['B'] })
  })

  it('new topic: a late reply with no one named needs no note', () => {
    const sentAt = relayGeneration('r')
    bumpRelayGeneration('r', 'topic')
    expect(relayTargets('r', sentAt, [])).toEqual({ targets: [] })
    expect(relayTargets('r', sentAt, ['B', 'C']).targets).toEqual([])
  })
})

// ---------- in the room store: a member's reply that arrives after the turn gave up ----------

const members = ['Muse', 'Dot'].map((name) => ({ name, botId: name, platform: 'dot' as const, accountId: name, cursor: 0 }))

/** (auto mode, so members' @ hand on.) Muse takes the message but answers nothing in time (so its reply comes late); Dot answers each `dot` reply in turn. */
function lateFixture(dot: string[] = ['ok']) {
  const room: CollabRoom = { id: 'room', title: 'Review', brief: '', members, mode: 'auto', limit: 8, messages: [] }
  useRooms.setState({ rooms: [room], speakers: {}, errors: {}, roundCaps: {}, slackDestinations: {} })
  useBotStore.setState({ bots: members.map((m) => ({
    id: m.botId, name: m.name, platformId: m.platform, accountIds: [m.accountId], activeAccountId: m.accountId
  } as Bot)) })
  const listeners = new Set<(msg: IncomingMessage) => void>()
  const sent: Record<string, OutgoingMessage[]> = { Muse: [], Dot: [] }
  let museTurn = ''
  vi.spyOn(adapterRegistry, 'get').mockReturnValue({ getStatus: () => 'online',
    onMessage: (listener: (msg: IncomingMessage) => void) => { listeners.add(listener); return () => listeners.delete(listener) },
    sendMessage: async (m: OutgoingMessage): Promise<SendReceipt> => {
      sent[m.accountId]!.push(m)
      m.onAccepted?.()
      if (m.accountId === 'Muse') museTurn = m.conversationId
      else for (const l of [...listeners]) l({ id: `dot-${sent.Dot!.length}`, accountId: 'Dot', conversationId: m.conversationId, text: dot.shift() ?? 'ok', createdAt: 1 } as IncomingMessage)
      return { messageId: 'receipt', acceptedAt: 1 }
    }
  } as unknown as PlatformAdapter)
  const lateFromMuse = (text: string) => {
    for (const l of [...listeners]) l({ id: 'late', accountId: 'Muse', conversationId: museTurn, text, createdAt: 2 } as IncomingMessage)
    vi.advanceTimersByTime(3_000)
  }
  return { sent, lateFromMuse }
}

const texts = () => useRooms.getState().rooms[0]!.messages.map((m) => m.text)

describe('relayGeneration in the room store', () => {
  afterEach(() => {
    for (const room of useRooms.getState().rooms) stopRoom(room.id)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('without a stop, a late reply with @Dot still hands on (unchanged)', async () => {
    vi.useFakeTimers()
    const { sent, lateFromMuse } = lateFixture(['[FINAL]\ndone'])
    await submitBrief('room', '@Muse review')
    lateFromMuse('@Dot please check')
    await vi.waitFor(() => expect(sent.Dot).toHaveLength(1))
    expect(texts()).not.toContain(RELAY_DROPPED_NOTE)
  })

  it('stop, then a late reply with @Dot: the reply is posted but Dot is not sent anything', async () => {
    vi.useFakeTimers()
    const { sent, lateFromMuse } = lateFixture()
    await submitBrief('room', '@Muse review')
    stopRoom('room')
    lateFromMuse('@Dot please check')
    await vi.advanceTimersByTimeAsync(10)
    expect(sent.Dot).toHaveLength(0)
    expect(texts().slice(-2)).toEqual(['@Dot please check', RELAY_DROPPED_NOTE])
    expect(useRooms.getState().speakers.room).toBeUndefined()
  })

  it('new topic, then a late reply with @Dot: posted after the divider, nobody is sent anything', async () => {
    vi.useFakeTimers()
    const { sent, lateFromMuse } = lateFixture()
    await submitBrief('room', '@Muse review')
    startNewTopic('room')
    lateFromMuse('@Dot please check')
    await vi.advanceTimersByTimeAsync(10)
    expect(sent.Dot).toHaveLength(0)
    expect(texts().slice(-3)).toEqual(['—— 新话题 ——', '@Dot please check', RELAY_DROPPED_NOTE])
  })

  it('pause → resume: a reply from a turn sent after the resume hands on to @Muse', async () => {
    const prompts: Record<string, string[]> = { Muse: [], Dot: [] }
    const replies: Record<string, string[]> = { Muse: ['@Dot your turn', '[FINAL]\nall done'], Dot: ['@Muse back to you'] }
    const room: CollabRoom = { id: 'room', title: 'Review', brief: '', members, mode: 'auto', limit: 8, messages: [] }
    useRooms.setState({ rooms: [room], speakers: {}, errors: {}, roundCaps: {}, slackDestinations: {} })
    useBotStore.setState({ bots: members.map((m) => ({
      id: m.botId, name: m.name, platformId: m.platform, accountIds: [m.accountId], activeAccountId: m.accountId
    } as Bot)) })
    let emit!: (msg: IncomingMessage) => void
    vi.spyOn(adapterRegistry, 'get').mockReturnValue({ getStatus: () => 'online',
      onMessage: (listener: typeof emit) => { emit = listener; return () => {} },
      sendMessage: async (m: OutgoingMessage): Promise<SendReceipt> => {
        prompts[m.accountId]!.push(m.text)
        if (m.accountId === 'Muse' && prompts.Muse!.length === 1) pauseRoomByButton('room')
        emit({ ...m, id: `r-${m.accountId}-${prompts[m.accountId]!.length}`, text: replies[m.accountId]!.shift() ?? 'ok', createdAt: 1 })
        return { messageId: 'receipt', acceptedAt: 1 }
      }
    } as unknown as PlatformAdapter)
    const round = submitBrief('room', '@Muse start')
    await vi.waitFor(() => expect(useRooms.getState().paused?.room?.next).toEqual(['Dot']))
    expect(prompts.Dot).toHaveLength(0)
    expect(resumeRoomByButton('room')).toBe(true)
    await round
    expect(prompts.Dot).toHaveLength(1)
    expect(prompts.Muse).toHaveLength(2)
    expect(texts()).not.toContain(RELAY_DROPPED_NOTE)
    expect(texts().at(-1)).toContain('all done')
  })
})
