import { afterEach, expect, it, vi } from 'vitest'
import { adapterRegistry } from '@adapters/registry'
import type { IncomingMessage, MuseOptionWidget, MuseRichWidget, OutgoingMessage, PlatformAdapter, SendReceipt } from '@adapters/types'
import type { Bot } from '@/types'
import { useBotStore } from '@/store/botStore'
import type { CollabRoom } from './model'
import { stopRoom, submitBrief, useRooms } from './roomStore'

const member = { name: 'Dot', botId: 'Dot', platform: 'dot' as const, accountId: 'Dot', cursor: 0 }
const chips: MuseOptionWidget = { kind: 'option', widgetId: 'w1', options: ['A', 'B'], buttonStyle: 'dotted_lines', baseVersion: 1 }
const card = { kind: 'idea_cards', widgetId: 'idea', cards: [{ title: '想法' }] } as unknown as MuseRichWidget

function fixture(reply: Partial<IncomingMessage>) {
  const room: CollabRoom = { id: 'room', title: 'T', brief: '', members: [member], mode: 'manual', limit: 4, messages: [] }
  useRooms.setState({ rooms: [room], speakers: {}, errors: {}, slackDestinations: {} })
  useBotStore.setState({ bots: [{ id: 'Dot', name: 'Dot', platformId: 'dot', accountIds: ['Dot'], activeAccountId: 'Dot' } as Bot] })
  let emit!: (msg: IncomingMessage) => void
  vi.spyOn(adapterRegistry, 'get').mockReturnValue({
    getStatus: () => 'online',
    onMessage: (listener: typeof emit) => { emit = listener; return () => {} },
    sendMessage: async (m: OutgoingMessage): Promise<SendReceipt> => {
      emit({ conversationId: m.conversationId, accountId: m.accountId, id: 'r1', createdAt: 1, text: '', ...reply })
      return { messageId: 'receipt', acceptedAt: 1 }
    }
  } as unknown as PlatformAdapter)
}

afterEach(() => {
  stopRoom('room')
  vi.restoreAllMocks()
})

it('keeps the option chips and cards a member reply carries', async () => {
  fixture({ text: '选一个', widgets: [chips], richWidgets: [card] })
  await submitBrief('room', '@Dot 给点方案')
  const post = useRooms.getState().rooms[0]!.messages.at(-1)!
  expect(post.authorBotId).toBe('Dot')
  expect(post.text).toBe('选一个')
  expect(post.widgets).toEqual([chips])
  expect(post.richWidgets).toEqual([card])
})

it('posts a reply that is only cards', async () => {
  fixture({ text: '', richWidgets: [card] })
  await submitBrief('room', '@Dot 来点灵感')
  const post = useRooms.getState().rooms[0]!.messages.at(-1)!
  expect(post.authorBotId).toBe('Dot')
  expect(post.richWidgets).toEqual([card])
  expect(useRooms.getState().errors.room).toBeFalsy()
})

it('reads older saved rooms without widget fields', () => {
  const current = useRooms.getState()
  const merged = useRooms.persist.getOptions().merge!({
    rooms: [{ id: 'old', title: 'Old', members: [member], messages: [{ id: 'm', author: 'Dot', authorBotId: 'Dot', text: 'hi' }] }]
  }, current) as typeof current
  expect(merged.rooms[0]!.messages[0]).toEqual({ id: 'm', author: 'Dot', authorBotId: 'Dot', text: 'hi' })
})
