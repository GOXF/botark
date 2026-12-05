// GOXF #69: the auto chat limit card (继续 / 调高并继续) and the count strip over the composer.
import { afterEach, expect, it, vi } from 'vitest'
import { adapterRegistry } from '@adapters/registry'
import type { IncomingMessage, OutgoingMessage, PlatformAdapter, SendReceipt } from '@adapters/types'
import type { Bot } from '@/types'
import { useBotStore } from '@/store/botStore'
import { MAX_ROOM_LIMIT, type CollabRoom, type RoomMember } from './model'
import { continueRoundCap, stopRoom, submitBrief, useRooms } from './roomStore'
import { roundCapLive, roundCapRaise, roundStripText } from './roundCap'

const members: RoomMember[] = ['Muse', 'Dot'].map((name) => ({ name, botId: name, platform: 'dot' as const, accountId: name, cursor: 0 }))

function fixture(respond: (m: OutgoingMessage) => string, limit: number) {
  const room: CollabRoom = { id: 'room', title: 'Review', brief: '', members, mode: 'auto', limit, messages: [] }
  useRooms.setState({ rooms: [room], speakers: {}, errors: {}, roundCaps: {}, turnProgress: {}, slackDestinations: {} })
  useBotStore.setState({ bots: members.map((m) => ({
    id: m.botId, name: m.name, platformId: m.platform, accountIds: [m.accountId], activeAccountId: m.accountId
  } as Bot)) })
  const listeners = new Set<(msg: IncomingMessage) => void>()
  const emit = (msg: IncomingMessage) => { for (const l of [...listeners]) l(msg) }
  let reply = 0
  const send = vi.fn(async (m: OutgoingMessage): Promise<SendReceipt> => {
    emit({ ...m, text: respond(m), createdAt: 1, id: `reply-${++reply}` } as IncomingMessage)
    return { messageId: 'receipt', acceptedAt: 1 }
  })
  vi.spyOn(adapterRegistry, 'get').mockReturnValue({ getStatus: () => 'online',
    onMessage: (listener: typeof emit) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    sendMessage: send
  } as unknown as PlatformAdapter)
  return send
}

const room = () => useRooms.getState().rooms[0]!
const cap = () => useRooms.getState().roundCaps.room

afterEach(() => {
  stopRoom('room')
  vi.restoreAllMocks()
})

it('is live only while it is the newest thing in a room that is not running', () => {
  const c = { id: 'cap1', limit: 20, waiting: ['Dot'], afterId: 'm2' }
  expect(roundCapLive(c, [{ id: 'm1' }, { id: 'm2' }], false)).toBe(true)
  expect(roundCapLive(c, [{ id: 'm1' }, { id: 'm2' }], true)).toBe(false)
  expect(roundCapLive(c, [{ id: 'm2' }, { id: 'm3' }], false)).toBe(false)
  expect(roundCapLive({ ...c, expired: true }, [{ id: 'm2' }], false)).toBe(false)
  expect(roundCapLive(undefined, [{ id: 'm2' }], false)).toBe(false)
})

it('offers the limit + 1 up to the max, and nothing at the max', () => {
  expect(roundCapRaise(20)).toEqual({ min: 21, max: MAX_ROOM_LIMIT, initial: MAX_ROOM_LIMIT })
  expect(roundCapRaise(29)).toEqual({ min: 30, max: 30, initial: 30 })
  expect(roundCapRaise(MAX_ROOM_LIMIT)).toBeUndefined()
})

it('shows the count strip only while a round counts', () => {
  expect(roundStripText({ turn: 3, limit: 20 }, '文案')).toBe('成员之间自动来回 3 / 20 次 · @文案 正在写')
  expect(roundStripText(undefined, '文案')).toBeUndefined()
  expect(roundStripText({ turn: 3, limit: 20 }, undefined)).toBeUndefined()
})

it('stops at the limit with a card, and 继续 resumes from the waiting member with the count starting over', async () => {
  // Two members keep @-ing each other until told to stop.
  let n = 0
  const send = fixture((m) => (++n >= 5 ? 'done' : m.accountId === 'Muse' ? `@Dot over to you (${n})` : `@Muse back to you (${n})`), 2)
  await submitBrief('room', '@Muse start')
  // User → Muse (free), Muse → Dot (1), Dot → Muse (2), then Muse → Dot is stopped.
  expect(room().messages.map((m) => m.author)).toEqual(['User', 'Muse', 'Dot', 'Muse'])
  expect(cap()).toMatchObject({ limit: 2, waiting: ['Dot'], afterId: room().messages.at(-1)!.id })
  expect(cap()!.expired).toBeFalsy()
  expect(useRooms.getState().errors.room).toBeUndefined()

  const first = cap()!.id
  expect(await continueRoundCap('room', first)).toBe(true)
  // Dot (1) and Muse (2) answer; the 5th reply is 'done' and ends it.
  expect(room().messages.map((m) => m.author)).toEqual(['User', 'Muse', 'Dot', 'Muse', 'Dot', 'Muse'])
  expect(send).toHaveBeenCalledTimes(5)
  expect(room().limit).toBe(2)
  expect(cap()).toMatchObject({ id: first, expired: true })
  // The used card can't run again.
  expect(await continueRoundCap('room', first)).toBe(false)
  expect(send).toHaveBeenCalledTimes(5)
})

it('调高并继续 refuses a limit that is not above the reached one', async () => {
  let n = 0
  fixture((m) => (++n >= 4 ? 'done' : m.accountId === 'Muse' ? `@Dot over to you (${n})` : `@Muse back to you (${n})`), 1)
  await submitBrief('room', '@Muse start')
  expect(cap()).toMatchObject({ limit: 1, waiting: ['Muse'] })
  // Not above the reached limit: refused.
  expect(await continueRoundCap('room', cap()!.id, 1)).toBe(false)
  expect(cap()!.expired).toBe(true)
})

it('raises the limit and continues', async () => {
  let n = 0
  fixture((m) => (++n >= 4 ? 'done' : m.accountId === 'Muse' ? `@Dot over to you (${n})` : `@Muse back to you (${n})`), 1)
  await submitBrief('room', '@Muse start')
  expect(await continueRoundCap('room', cap()!.id, 5)).toBe(true)
  expect(room().limit).toBe(5)
  expect(room().messages.map((m) => m.author)).toEqual(['User', 'Muse', 'Dot', 'Muse', 'Dot'])
})

it('folds the card away when the room gets a new message or a stale id is used', async () => {
  let n = 0
  fixture((m) => (++n, m.accountId === 'Muse' ? `@Dot over to you (${n})` : `@Muse back to you (${n})`), 1)
  await submitBrief('room', '@Muse start')
  const id = cap()!.id
  expect(await continueRoundCap('room', 'cap-old')).toBe(false)
  expect(cap()!.expired).toBeFalsy()
  await submitBrief('room', '先这样，明天再说', { start: false })
  expect(cap()).toMatchObject({ id, expired: true })
  expect(roundCapLive(cap(), room().messages, false)).toBe(false)
  expect(await continueRoundCap('room', id)).toBe(false)
})
