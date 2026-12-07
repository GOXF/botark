import { expect, it } from 'vitest'
import type { RoomMember, RoomMessage } from './model'
import { chainSummary, collabChain, foldChain, queuedHops } from './collabChain'

const members = ([['g', 'Grok'], ['d', 'Dot'], ['k', 'Kimi'], ['h', 'Hermes']]).map(([botId, name]) =>
  ({ botId, name, platform: 'dot', accountId: botId, cursor: 0 }) as RoomMember)
const post = (id: string, author: string, extra: Partial<RoomMessage> = {}): RoomMessage =>
  ({ id, author, authorBotId: author[0]!.toLowerCase(), text: id, ...extra })

const messages: RoomMessage[] = [
  { id: 'old', author: 'User', text: 'earlier' },
  post('o1', 'Grok'),
  { id: 'h', author: 'User', text: '写个三段周报' },
  post('p1', 'Grok', { handoffBotIds: ['d'] }),
  post('p2', 'Dot', { courtesy: true, failures: [{ botId: 'h', name: 'Hermes', error: 'timeout' }] }),
  { id: 'n', author: 'BotArk', notice: true, text: 'notice' },
  post('p3', 'Grok', { handoffBotIds: ['k', 'h'] }),
  { id: 't', author: 'Tool', localOnly: true, text: 'tool' }
]

it('builds the chain of one round (#103)', () => {
  expect(collabChain(messages, 'h').map((h) => `${h.name}:${h.state}`)).toEqual(['Grok:done', 'Dot:courtesy', 'Hermes:failed', 'Grok:done'])
  expect(collabChain(messages, 'h')[0]!.messageId).toBe('p1')
  expect(collabChain(messages, 'old').map((h) => h.name)).toEqual(['Grok'])
  expect(collabChain(messages, 'missing')).toEqual([])
})

it('adds live and queued hops only for the running round (#103)', () => {
  expect(collabChain(messages, 'h', ['Kimi']).at(-1)).toEqual({ name: 'Kimi', state: 'live' })
  expect(collabChain(messages, 'old', ['Kimi']).some((h) => h.state === 'live')).toBe(false)
  expect(queuedHops(messages, 'h', members, ['Kimi'])).toEqual([{ name: 'Hermes', state: 'queued' }])
  expect(queuedHops([...messages, post('p4', 'Hermes')], 'h', members, ['Kimi'])).toEqual([])
  expect(queuedHops(messages, 'old', members, [])).toEqual([])
})

it('folds long chains and writes the summary (#103)', () => {
  const hops = collabChain(messages, 'h', ['Kimi'])
  expect(foldChain(hops)).toBe(hops)
  const long = [...hops, { name: 'Grok', state: 'queued' as const }]
  const folded = foldChain(long)
  expect(folded).toHaveLength(5)
  expect(folded[1]).toEqual({ fold: 2, names: ['@Dot（客套）', '@Hermes（失败）'] })
  expect(chainSummary(collabChain(messages, 'h'))).toBe('本轮 4 棒：@Grok → @Dot（客套） → @Hermes（失败） → @Grok')
})
