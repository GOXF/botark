import { afterEach, expect, it, vi } from 'vitest'
import { adapterRegistry } from '@adapters/registry'
import type { IncomingMessage, OutgoingMessage, PlatformAdapter, SendReceipt } from '@adapters/types'
import type { Bot } from '@/types'
import { useBotStore } from '@/store/botStore'
import type { CollabRoom, RoomMember } from './model'
import { stopRoom, submitBrief, updateRoomConfig, useRooms } from './roomStore'

const roster: RoomMember[] = ['Muse', 'Dot', 'Cue'].map((name) => ({ name, botId: name, platform: 'dot' as const, accountId: name, cursor: 0 }))

function fixture(room: Partial<CollabRoom>, respond: (m: OutgoingMessage) => Promise<string> | string) {
  useRooms.setState({ rooms: [{ id: 'room', title: '群', brief: '', members: roster, mode: 'auto', limit: 8, messages: [], ...room }], speakers: {}, errors: {}, slackDestinations: {} })
  useBotStore.setState({ bots: roster.map((m) => ({ id: m.botId, name: m.name, platformId: m.platform, accountIds: [m.accountId], activeAccountId: m.accountId } as Bot)) })
  const listeners = new Set<(msg: IncomingMessage) => void>()
  const sent: OutgoingMessage[] = []
  let running = 0
  let peak = 0
  vi.spyOn(adapterRegistry, 'get').mockReturnValue({
    getStatus: () => 'online',
    onMessage: (listener: (msg: IncomingMessage) => void) => { listeners.add(listener); return () => listeners.delete(listener) },
    sendMessage: async (m: OutgoingMessage): Promise<SendReceipt> => {
      sent.push(m)
      peak = Math.max(peak, ++running)
      await new Promise((r) => setTimeout(r, 10))
      const text = await respond(m)
      running--
      for (const l of [...listeners]) l({ ...m, text, createdAt: 1, id: `in-${m.conversationId}` } as IncomingMessage)
      return { messageId: 'receipt', acceptedAt: 1 }
    }
  } as unknown as PlatformAdapter)
  return { sent, peak: () => peak }
}

afterEach(() => {
  for (const room of useRooms.getState().rooms) stopRoom(room.id)
  vi.restoreAllMocks()
})

it('并行模式：@全体 时三人同时发送、各自落一条带「并行」阶段的回复', async () => {
  const f = fixture({ workflow: 'parallel' }, (m) => `${m.accountId} 回复`)
  await submitBrief('room', '@全体 各说一句')
  expect(f.sent).toHaveLength(3)
  expect(f.peak()).toBe(3)
  const posts = useRooms.getState().rooms[0]!.messages.filter((m) => m.authorBotId)
  expect(posts.map((p) => p.text).sort()).toEqual(['Cue 回复', 'Dot 回复', 'Muse 回复'])
  expect(posts.every((p) => p.stage?.kind === 'parallel')).toBe(true)
  expect(f.sent[0]!.text).toContain('各自独立')
})

it('并行模式：一人失败记 failures，其他人照常', async () => {
  fixture({ workflow: 'parallel' }, (m) => { if (m.accountId === 'Dot') throw new Error('boom'); return 'ok' })
  await submitBrief('room', '说说')
  const room = useRooms.getState().rooms[0]!
  expect(room.messages.filter((m) => m.authorBotId)).toHaveLength(2)
  expect(room.messages[0]!.failures?.map((x) => x.botId)).toEqual(['Dot'])
})

it('评审模式：初稿 → 审阅 → 定稿，定稿记为 finalId', async () => {
  fixture({ workflow: 'review' }, (m) => m.accountId === 'Cue' ? '[FINAL]\n终稿' : `${m.accountId} 稿`)
  await submitBrief('room', '写计划')
  const room = useRooms.getState().rooms[0]!
  const posts = room.messages.filter((m) => m.authorBotId)
  expect(posts.map((p) => p.stage?.kind)).toEqual(['draft', 'review', 'final'])
  expect(room.finalId).toBe(posts[2]!.id)
})

it('default 模式行为不变；updateRoomConfig 可设置并清除工作流', async () => {
  const f = fixture({}, () => '[FINAL]\n好')
  updateRoomConfig('room', { workflow: 'relay', relayHops: 9 })
  expect(useRooms.getState().rooms[0]).toMatchObject({ workflow: 'relay', relayHops: 3 })
  updateRoomConfig('room', { workflow: 'default' })
  expect(useRooms.getState().rooms[0]!.workflow).toBeUndefined()
  await submitBrief('room', '你好')
  expect(f.sent).toHaveLength(1)
  expect(useRooms.getState().rooms[0]!.messages.filter((m) => m.authorBotId)[0]!.stage).toBeUndefined()
})
