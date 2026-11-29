import { beforeEach, describe, expect, it } from 'vitest'
import { useConversationTitles } from '@/services/workspaceSync'
import {
  freshReplies,
  memberStreamKey,
  postSourcedReply,
  projectFrameReader,
  sourcedPostId,
  streamingReply,
  useRoomMemberStreams
} from './harkProjectReplies'
import type { CollabRoom } from './model'
import { useRooms } from './roomStore'

const user = (id: string, content = 'hi') => ({ id, role: 'user', content })
const reply = (id: string, content: string, isStreaming = false) => ({ id, role: 'assistant', content, isStreaming })

const room = (): CollabRoom => ({
  id: 'room', title: 'Review', brief: '', mode: 'auto', limit: 6, messages: [],
  members: [{ botId: 'h', name: 'Hark', platform: 'hark', accountId: 'acc', sessionId: 'room-session', cursor: 0 }]
})
const posts = () => useRooms.getState().rooms[0]!.messages

beforeEach(() => {
  useRooms.setState({ rooms: [room()], speakers: {}, errors: {}, slackDestinations: {} })
  useConversationTitles.setState({}, true)
  useRoomMemberStreams.setState({}, true)
})

describe('freshReplies', () => {
  it('takes the first frame as the baseline and posts only replies finished after it', () => {
    const first = freshReplies(undefined, [user('u1'), reply('a1', '旧回复'), reply('a2', '写到一半', true)])
    expect(first.fresh).toEqual([])
    const second = freshReplies(first.seen, [user('u1'), reply('a1', '旧回复'), reply('a2', '写完了'), user('u2'), reply('a3', '新回复')])
    expect(second.fresh.map((m) => m.id)).toEqual(['a2', 'a3'])
    // The same frame again posts nothing.
    expect(freshReplies(second.seen, [reply('a2', '写完了'), reply('a3', '新回复')]).fresh).toEqual([])
  })

  it('skips user, streaming, empty and tool-only replies', () => {
    const { seen } = freshReplies(undefined, [])
    const next = freshReplies(seen, [user('u1', '用户'), reply('s', '还在写', true), reply('e', '  '), { id: 't', role: 'assistant', content: '', toolCalls: [{}] }, null, { role: 'assistant' }])
    expect(next.fresh).toEqual([])
    expect(next.seen.has('e') && next.seen.has('t')).toBe(true)
    expect(next.seen.has('s')).toBe(false)
  })

  it('reads the reply being written', () => {
    expect(streamingReply([reply('a1', '完成'), reply('a2', '正在写', true)])).toBe('正在写')
    expect(streamingReply([reply('a1', '完成'), reply('a2', '', true)])).toBeUndefined()
    expect(streamingReply([reply('a1', '完成')])).toBeUndefined()
  })
})

describe('postSourcedReply', () => {
  it('posts as the member with the project it came from, once', () => {
    useConversationTitles.setState({ other: '售后核对' })
    expect(postSourcedReply('room', 'h', 'other', { id: 'a9', content: ' 做完了 ' })).toBe(true)
    expect(postSourcedReply('room', 'h', 'other', { id: 'a9', content: '做完了' })).toBe(false)
    expect(posts()).toHaveLength(1)
    expect(posts()[0]).toMatchObject({
      id: sourcedPostId('a9'), author: 'Hark', authorBotId: 'h', text: '做完了',
      localOnly: true, sourceConversationId: 'other', sourceTitle: '售后核对'
    })
    expect(posts()[0]!.final).toBeUndefined()
    expect(posts()[0]!.handoffBotIds).toBeUndefined()
  })

  it('never posts the room’s own session or an empty reply', () => {
    expect(postSourcedReply('room', 'h', 'room-session', { id: 'a1', content: '本群回复' })).toBe(false)
    expect(postSourcedReply('room', 'h', 'other', { id: 'a2', content: '   ' })).toBe(false)
    expect(postSourcedReply('room', 'nobody', 'other', { id: 'a3', content: '谁' })).toBe(false)
    expect(posts()).toEqual([])
  })

  it('keeps posts across a reload: a new reader posts nothing already there', () => {
    const frame = [reply('a1', '旧')]
    const first = projectFrameReader('room', { botId: 'h' }, 'other')
    first.read(frame)
    first.read([...frame, reply('a2', '新的')])
    expect(posts().map((m) => m.id)).toEqual([sourcedPostId('a2')])
    // After a restart the first frame is again only a baseline, and the id check holds too.
    const again = projectFrameReader('room', { botId: 'h' }, 'other')
    again.read([...frame, reply('a2', '新的')])
    again.read([...frame, reply('a2', '新的')])
    expect(posts()).toHaveLength(1)
  })
})

describe('projectFrameReader in the room’s session', () => {
  it('shows the reply being written as a live bubble and posts nothing', () => {
    const reader = projectFrameReader('room', { botId: 'h' }, 'room-session')
    reader.read([reply('a1', '旧')])
    reader.read([reply('a1', '旧'), reply('a2', '边写边显示', true)])
    expect(useRoomMemberStreams.getState()[memberStreamKey('room', 'h')]).toBe('边写边显示')
    reader.read([reply('a1', '旧'), reply('a2', '边写边显示，完成')])
    expect(useRoomMemberStreams.getState()[memberStreamKey('room', 'h')]).toBeUndefined()
    expect(posts()).toEqual([])
    reader.read([reply('a3', '又在写', true)])
    reader.stop()
    expect(useRoomMemberStreams.getState()[memberStreamKey('room', 'h')]).toBeUndefined()
  })
})
