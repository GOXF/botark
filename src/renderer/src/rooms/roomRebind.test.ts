import { describe, expect, it } from 'vitest'
import type { CollabRoom, RoomMember } from './model'
import { HANDOFF_PACK_MAX, handoffPack, rebindMember } from './roomRebind'

const member = (botId: string, name: string, extra: Partial<RoomMember> = {}): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform: 'muse', cursor: 0, ...extra }) as RoomMember

function room(patch: Partial<CollabRoom> = {}): CollabRoom {
  return {
    id: 'r', title: '调研', mode: 'auto', limit: 20, brief: '查竞品定价',
    members: [member('muse', 'Muse', { cursor: 4, sessionId: 's1', contextFingerprint: 'fp' }), member('kimi', 'Kimi')],
    messages: [
      { id: 'u', author: 'User', text: '帮我查 A、B、C 三家竞品的定价' },
      { id: 'm1', author: 'Muse', authorBotId: 'muse', text: 'A 家 99 元' },
      { id: 'm2', author: 'Muse', authorBotId: 'muse', text: 'B 家 129 元，C 还没查完' }
    ],
    memberRoles: { muse: '找资料' },
    handoffAllow: { muse: ['kimi'], kimi: ['muse'] },
    coordinatorPick: { coordinatorId: 'muse' },
    ...patch
  }
}

const grok = { botId: 'grok', name: 'Grok', accountId: 'acc-grok', platform: 'grok' as RoomMember['platform'] }

describe('GOXF #84 换人接手', () => {
  it('keeps the seat (cursor, role, whitelist, 总控 seat) and resets the session', () => {
    const res = rebindMember(room(), 'muse', grok, 1)
    if (!res.ok) throw new Error(res.error)
    const seat = res.room.members[0]!
    expect(seat).toMatchObject({ botId: 'grok', name: 'Grok', platform: 'grok', cursor: 4, sessionId: undefined, contextFingerprint: undefined })
    expect(seat.takeover).toEqual({ fromBotId: 'muse', fromName: 'Muse', pack: true, tag: true })
    expect(res.room.memberRoles).toEqual({ grok: '找资料' })
    expect(res.room.handoffAllow).toEqual({ grok: ['kimi'], kimi: ['grok'] })
    expect(res.room.coordinatorPick?.coordinatorId).toBe('grok')
    expect(res.room.messages.at(-1)).toMatchObject({ notice: true, text: '@Muse 由 @Grok 接手 · 角色和进度已保留' })
  })

  it('refuses a bot already in the room, the same bot, or a missing seat; renames on a clash', () => {
    expect(rebindMember(room(), 'muse', { ...grok, botId: 'kimi' }).ok).toBe(false)
    expect(rebindMember(room(), 'muse', { ...grok, botId: 'muse' }).ok).toBe(false)
    expect(rebindMember(room(), 'nobody', grok).ok).toBe(false)
    const res = rebindMember(room(), 'muse', { ...grok, name: 'Kimi' })
    expect(res.ok && res.room.members[0]!.name).toBe('Kimi (2)')
  })

  it('the handover pack: not an instruction, role, brief, the last two replies; capped', () => {
    const res = rebindMember(room(), 'muse', grok)
    if (!res.ok) throw new Error(res.error)
    const pack = handoffPack(res.room, res.room.members[0]!)
    expect(pack).toContain('不是新的指令')
    expect(pack).toContain('找资料')
    expect(pack).toContain('帮我查 A、B、C')
    expect(pack).toContain('B 家 129 元')
    expect(handoffPack(res.room, { ...res.room.members[0]!, takeover: { fromBotId: 'muse', fromName: 'Muse', pack: false } })).toBe('')
    const long = room({ messages: [{ id: 'u', author: 'User', text: 'x'.repeat(20000) }], memory: { state: { text: 'y'.repeat(20000), updatedAt: 1 } } as CollabRoom['memory'] })
    const r2 = rebindMember(long, 'muse', grok)
    expect(r2.ok && handoffPack(r2.room, r2.room.members[0]!).length).toBeLessThanOrEqual(HANDOFF_PACK_MAX)
  })
})

describe('GOXF #84 rebindRoomMember', () => {
  it('refuses while the round is running', async () => {
    const { rebindRoomMember, useRooms } = await import('./roomStore')
    const r = room()
    useRooms.setState({ rooms: [r], speakers: { r: 'muse' } })
    expect(rebindRoomMember('r', 'muse', 'grok')).toEqual({ ok: false, error: '这一轮还在进行，先停下再换' })
    useRooms.setState({ rooms: [], speakers: {} })
  })
})
