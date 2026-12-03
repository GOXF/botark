import { beforeEach, describe, expect, it } from 'vitest'
import type { AdapterEvent, AdapterListener } from '@adapters/types'
import type { AttachmentMeta } from '@adapters/types'
import type { RoomMember } from './model'
import { clearRoomLive, memberLive, trackRoomTurn, useRoomLive } from './roomLive'
import { speakingMembers } from './RoomParallelLive'
import { relayNote, reviewNote } from './roomWorkflow'

function fakeAdapter() {
  const listeners = new Set<AdapterListener>()
  return {
    adapter: { subscribe: (l: AdapterListener) => { listeners.add(l); return () => { listeners.delete(l) } } },
    emit: (e: AdapterEvent) => listeners.forEach((l) => l(e))
  }
}
const delta = (conversationId: string, accountId: string, text: string): AdapterEvent =>
  ({ type: 'message_delta', conversationId, accountId, messageId: conversationId, text })

describe('并行时实时气泡按成员分开（v32）', () => {
  beforeEach(() => useRoomLive.setState({ live: {}, members: {} }))

  it('两位成员各自一个气泡，房间级仍有值（向后兼容）', () => {
    const { adapter, emit } = fakeAdapter()
    const stopA = trackRoomTurn('r', adapter, 'accA', 't-a', () => undefined, 'a')
    const stopB = trackRoomTurn('r', adapter, 'accB', 't-b', () => undefined, 'b')
    expect(useRoomLive.getState().members.r).toEqual({ a: {}, b: {} })
    emit(delta('t-a', 'accA', '甲的回答'))
    emit(delta('t-b', 'accB', '乙的回答'))
    const s = useRoomLive.getState()
    expect(memberLive(s, 'r', 'a')?.text).toBe('甲的回答')
    expect(memberLive(s, 'r', 'b')?.text).toBe('乙的回答')
    expect(s.live.r?.text).toBe('乙的回答')
    stopA(); clearRoomLive('r', 'a')
    expect(useRoomLive.getState().members.r).toEqual({ b: { text: '乙的回答' } })
    expect(useRoomLive.getState().live.r?.text).toBe('乙的回答')
    stopB(); clearRoomLive('r', 'b')
    expect(useRoomLive.getState().members.r).toBeUndefined()
    expect(useRoomLive.getState().live.r).toBeUndefined()
  })

  it('不给成员时行为同旧版', () => {
    const { adapter, emit } = fakeAdapter()
    const stop = trackRoomTurn('r', adapter, 'acc', 't', () => undefined)
    emit(delta('t', 'acc', '旧'))
    expect(useRoomLive.getState().live.r?.text).toBe('旧')
    expect(useRoomLive.getState().members.r).toBeUndefined()
    stop(); clearRoomLive('r')
    expect(useRoomLive.getState().live.r).toBeUndefined()
  })

  it('speakers「A、B」拆回成员', () => {
    const m = (name: string) => ({ botId: name, name }) as RoomMember
    expect(speakingMembers([m('码农'), m('主编'), m('文案')], '码农、主编').map((x) => x.name)).toEqual(['码农', '主编'])
    expect(speakingMembers([m('码农')], undefined)).toEqual([])
  })
})

describe('阶段说明（气泡下一行）', () => {
  const file = { id: 'f', name: 'review-stage-1.md', mimeType: 'text/markdown', size: 1 } as AttachmentMeta
  it('评审：附件 / 截断 / 内联', () => {
    const long = '字'.repeat(1840)
    expect(reviewNote(long, { inline: '', attachments: [file], truncated: false }, '码农')).toBe('前稿 1,840 字，已作为附件 review-stage-1.md 发给 @码农')
    expect(reviewNote(long, { inline: '', attachments: [], truncated: true }, '码农')).toBe('前稿 1,840 字，已截断，只给 @码农 前 4,500 字')
    expect(reviewNote('短', { inline: '短', attachments: [], truncated: false }, '码农')).toBeUndefined()
  })
  it('接力：超过 600 字才注明', () => {
    expect(relayNote('调研', '字'.repeat(601))).toBe('收到 @调研 回复的前 600 字')
    expect(relayNote('调研', '短')).toBeUndefined()
  })
})
