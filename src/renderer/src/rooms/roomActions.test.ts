import { expect, it, vi } from 'vitest'
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import { attachmentLabel, attachmentOnlyText, attachmentWarnings, platformAccepts, sendableAttachments } from './roomAttachments'
import { findRetryTarget, roomDeliveryState } from './roomRetry'
import { toggleReaction } from './roomReactions'
import { loginKind, offlineMembers } from './roomConnection'
import { roomShareItems, selectShareItems } from './roomShare'
import { mentionCandidatesFor, withMention } from './roomMention'
import { roomReferenceDraft, saveRoomReferenceDraft } from './roomComposerEvents'

const member = (name: string, platform: RoomMember['platform'] = 'dot'): RoomMember =>
  ({ name, botId: name, platform, accountId: `acc-${name}`, cursor: 0 })
const pdf = { id: 'f1', name: 'a.pdf', mimeType: 'application/pdf', size: 3, dataBase64: 'AAA' }
const zip = { id: 'f2', name: 'b.zip', mimeType: 'application/zip', size: 3, dataBase64: 'AAA' }
const png = { id: 'f3', name: 'c.png', mimeType: 'image/png', size: 3, dataBase64: 'AAA' }

it('sends each platform only the files it takes', () => {
  expect(sendableAttachments('hark', [pdf, zip, png])).toHaveLength(3)
  expect(sendableAttachments('hermes', [pdf, png]).map((f) => f.name)).toEqual(['c.png'])
  expect(sendableAttachments('gemini', [pdf, zip, png]).map((f) => f.name)).toEqual(['a.pdf', 'c.png'])
  expect(sendableAttachments('antigravity', [png])).toEqual([])
  expect(sendableAttachments('dot', [{ ...zip, dataBase64: undefined }])).toEqual([])
  expect(platformAccepts('ds-bot', zip)).toBe(false)
})

it('warns about members that only get file names', () => {
  expect(attachmentWarnings([member('A', 'hark'), member('B', 'hermes')], [pdf, png])).toEqual([{ member: 'B', files: ['a.pdf'] }])
  expect(attachmentWarnings([member('B', 'hermes')], [])).toEqual([])
  expect(attachmentLabel(png)).toBe('[图片: c.png]')
  expect(attachmentLabel(pdf)).toBe('[文件: a.pdf]')
  expect(attachmentOnlyText([png])).toBe('请看图片。')
  expect(attachmentOnlyText([png, pdf])).toBe('请看附件。')
})

const msg = (id: string, extra: Partial<RoomMessage> = {}): RoomMessage => ({ id, author: 'User', text: id, ...extra })

it('finds which member a failure notice retries, and for which message', () => {
  const room: Pick<CollabRoom, 'members' | 'messages'> = {
    members: [member('Muse'), member('Dot')],
    messages: [
      msg('ask', { failures: [{ botId: 'Dot', name: 'Dot', error: 'x', noticeId: 'n1' }] }),
      msg('n1', { author: 'BotArk', notice: true, text: 'Dot 本轮未送达。' }),
      msg('post', { author: 'Muse', authorBotId: 'Muse', text: '@Dot 看看' }),
      msg('n2', { author: 'BotArk', notice: true, text: 'Dot 已收到消息，本轮还没有回复。' }),
      msg('n3', { author: 'BotArk', notice: true, text: '群聊没有可对话的成员' }),
      msg('n4', { author: 'BotArk', notice: true, text: 'Dot 本轮可能已送达，未确认。' })
    ]
  }
  expect(findRetryTarget(room, 'n1')).toEqual({ messageId: 'ask', botId: 'Dot', noticeId: 'n1' })
  expect(findRetryTarget(room, 'n2')).toEqual({ messageId: 'post', botId: 'Dot', noticeId: 'n2' })
  expect(findRetryTarget(room, 'n3')).toBeUndefined()
  expect(findRetryTarget(room, 'n4')).toEqual({ messageId: 'post', botId: 'Dot', noticeId: 'n4' })
  expect(findRetryTarget(room, 'ask')).toBeUndefined()
})

it('says whether a human message got there', () => {
  const reply = msg('r', { author: 'Muse', authorBotId: 'Muse' })
  expect(roomDeliveryState([msg('a')], 'a', true)).toBe('replying')
  expect(roomDeliveryState([msg('a')], 'a', false)).toBeUndefined()
  expect(roomDeliveryState([msg('a'), reply], 'a', false)).toBe('sent')
  expect(roomDeliveryState([msg('a'), msg('b')], 'a', true)).toBeUndefined()
  expect(roomDeliveryState([msg('a', { failures: [{ botId: 'D', name: 'D', error: 'offline' }] })], 'a', false)).toBe('failed')
  expect(roomDeliveryState([msg('a', { failures: [{ botId: 'D', name: 'D', error: 'x', delivered: true }] })], 'a', false)).toBe('no-reply')
  expect(roomDeliveryState([msg('a', { failures: [{ botId: 'D', name: 'D', error: 'x', uncertain: true }] })], 'a', false)).toBe('uncertain')
  expect(roomDeliveryState([msg('a', { failures: [
    { botId: 'D', name: 'D', error: 'x', uncertain: true }, { botId: 'E', name: 'E', error: 'offline' }
  ] })], 'a', false)).toBe('failed')
  expect(roomDeliveryState([msg('a', { failures: [{ botId: 'D', name: 'D', error: 'x' }] }), reply], 'a', false)).toBe('partial')
  expect(roomDeliveryState([reply], 'r', false)).toBeUndefined()
})

it('toggles reactions', () => {
  expect(toggleReaction(undefined, '👍')).toEqual(['👍'])
  expect(toggleReaction(['👍', '🔥'], '👍')).toEqual(['🔥'])
})

it('lists members that are offline or signed out', () => {
  const ms = [member('A'), member('B'), member('C')]
  expect(offlineMembers(ms, { 'acc-A': { status: 'online' }, 'acc-B': { status: 'error' } }).map((m) => m.name)).toEqual(['B', 'C'])
  expect(loginKind('hark')).toBe('browser')
  expect(loginKind('gemini')).toBe('settings')
  expect(loginKind('hermes')).toBe('connect')
})

it('turns a group chat into share page messages', () => {
  const room = {
    id: 'room',
    messages: [
      msg('ask', { text: '写个标题', createdAt: 1 }),
      msg('n', { author: 'BotArk', notice: true, text: 'Dot 本轮未送达。' }),
      msg('tool', { author: 'Tool', text: 'ls' }),
      msg('m1', { author: 'Muse', authorBotId: 'Muse', text: '草稿', createdAt: 2 }),
      msg('m2', { author: 'Dot', authorBotId: 'Dot', text: '[FINAL]\n定稿', createdAt: 3 })
    ]
  }
  const items = roomShareItems(room)
  expect(items.map((m) => [m.id, m.role, m.text])).toEqual([
    ['ask', 'user', '写个标题'], ['m1', 'bot', '**Muse**\n\n草稿'], ['m2', 'bot', '**Dot**\n\n定稿']
  ])
  expect(selectShareItems(items, 'focus', { focusId: 'm2' }).map((m) => m.id)).toEqual(['ask', 'm1', 'm2'])
  expect(selectShareItems(items, 'single', { firstId: 'm1' }).map((m) => m.id)).toEqual(['m1'])
  expect(selectShareItems(items, 'range', { firstId: 'm1', lastId: 'm2' }).map((m) => m.id)).toEqual(['m1', 'm2'])
  expect(selectShareItems(items, 'range', { firstId: 'm2', lastId: 'm1' })).toEqual([])
  expect(selectShareItems(items, 'all', {})).toHaveLength(3)
})

it('completes @mentions as before the split', () => {
  const ms = [member('Muse'), member('Dot')]
  expect(mentionCandidatesFor('hi @mu', ms).map((m) => m.name)).toEqual(['Muse'])
  expect(mentionCandidatesFor('hi', ms)).toEqual([])
  expect(mentionCandidatesFor('@Dot ', ms)).toEqual([])
  expect(withMention('hi @mu', 'Muse')).toBe('hi @Muse ')
  expect(withMention('hi', 'Dot')).toBe('hi @Dot ')
})

it('keeps unsent references per group chat', () => {
  saveRoomReferenceDraft('r1', [{ label: 'a', text: 'b' }])
  expect(roomReferenceDraft('r1')).toEqual([{ label: 'a', text: 'b' }])
  expect(roomReferenceDraft('r2')).toEqual([])
  saveRoomReferenceDraft('r1', [])
  expect(roomReferenceDraft('r1')).toEqual([])
})

it('retries one member on the same message, replacing its old notice', async () => {
  const { useRooms } = await import('./roomStore')
  const { retryRoomMember } = await import('./roomRetry')
  const { toggleRoomReaction } = await import('./roomReactions')
  useRooms.setState({
    rooms: [{
      id: 'retry-room', title: 'T', members: [member('Muse'), member('Dot')], mode: 'manual', limit: 4, brief: '',
      messages: [
        msg('ask', { text: '@Dot 在吗', failures: [{ botId: 'Dot', name: 'Dot', error: 'offline', noticeId: 'n1' }] }),
        msg('n1', { author: 'BotArk', notice: true, text: 'Dot 本轮未送达。' })
      ]
    }]
  })
  toggleRoomReaction('retry-room', 'ask', '👍')
  expect(retryRoomMember('retry-room', { messageId: 'ask', botId: 'Dot' })).toBe(true)
  const room = () => useRooms.getState().rooms.find((r) => r.id === 'retry-room')!
  expect(room().messages.some((m) => m.id === 'n1')).toBe(false)
  expect(room().messages.filter((m) => m.id === 'ask')).toHaveLength(1)
  expect(room().messages[0]!.reactions).toEqual(['👍'])
  // No adapter in tests: the retry fails again and gets a fresh notice.
  await vi.waitFor(() => expect(room().messages[0]!.failures?.[0]?.noticeId).toBeTruthy())
  expect(room().messages[0]!.failures?.[0]?.noticeId).not.toBe('n1')
  expect(retryRoomMember('retry-room', { messageId: 'gone', botId: 'Dot' })).toBe(false)
})
