import { describe, expect, it } from 'vitest'
import { turnPrompt, type CollabRoom } from './model'
import type { RoomMember } from './model'
import { decideRoute, isQuotaError, messageRouteSteps, nextSeat, quotedMember, resolveSeatIds, routeLineText } from './roomCoordinator'

const m = (botId: string, name: string): RoomMember => ({ botId, name, accountId: 'a-' + botId, platform: 'meta-muse', cursor: 0 })
const coder = m('a', '码农')
const writer = m('b', '文案')
const boss = m('z', '总控')
const backup = m('y', '备用')
const members = [coder, writer]
const profiles = [
  { member: coder, text: '码农 写代码、改 bug、TypeScript 和 React 前端' },
  { member: writer, text: '文案 写公众号文章、润色标题和营销文案' }
]
const seats = { coordinator: boss, backup }
const route = (text: string, extra: Partial<Parameters<typeof decideRoute>[0]> = {}) =>
  decideRoute({ text, members, profiles, auto: true, seats, ...extra })

describe('decideRoute', () => {
  it('@ a member → that member, with a line', () => {
    const d = route('@文案 你好')
    expect(d).toMatchObject({ kind: 'members', members: [writer], step: { reason: 'mention', name: '文案' } })
  })
  it('quoting a bot message → that bot', () => {
    expect(route('这句再改改', { references: [{ label: '引用 码农：已改', text: '已改', fromBotId: 'a' }] }))
      .toMatchObject({ kind: 'members', members: [coder], step: { reason: 'quote' } })
    expect(quotedMember([{ label: '引用 文案：标题', text: '标题' }], members)).toBe(writer)
  })
  it('score picks one member', () => {
    expect(route('这个 React 页面有个 bug，帮我改代码')).toMatchObject({ kind: 'members', members: [coder], step: { reason: 'score' } })
  })
  it('no clear member → 总控', () => {
    expect(route('你好')).toEqual({ kind: 'coordinator', reason: 'no-pick' })
  })
  it('several members needed → 总控', () => {
    expect(route('大家一起把 React 代码和公众号文章都弄好')).toEqual({ kind: 'coordinator', reason: 'multi' })
  })
  it('@总控 → 总控, even when the 总控 bot is not a member', () => {
    expect(route('@总控 安排一下')).toEqual({ kind: 'coordinator', reason: 'asked' })
  })
  it('without a 总控 the old behaviour stays (no pick → none)', () => {
    expect(route('你好', { seats: {} })).toEqual({ kind: 'none' })
  })
  it('manual mode: no @ → none', () => {
    expect(route('这个 React 页面有个 bug', { auto: false })).toEqual({ kind: 'none' })
  })
})

describe('nextSeat', () => {
  const base = { seats, text: '你好', profiles, tried: new Set(['z']) }
  it('总控 out of quota → 备用', () => {
    const r = nextSeat({ ...base, failedSeat: 'coordinator', failed: boss, detail: 'You have reached your usage limit' })
    expect(r?.member).toBe(backup)
    expect(routeLineText(r!.step)).toBe('总控 @总控 额度不足，改由备用总控 @备用')
  })
  it('备用 errors → best-scored online member', () => {
    const r = nextSeat({ ...base, text: '帮我改 React bug', failedSeat: 'backup', failed: backup, detail: 'network down', tried: new Set(['z', 'y']) })
    expect(r?.member).toBe(coder)
    expect(routeLineText(r!.step)).toBe('备用总控 @备用 报错，改由打分最高的在线成员 @码农')
  })
  it('总控 errors with no 备用 → best member that matched', () => {
    const r = nextSeat({ ...base, text: '帮我改 React bug', seats: { coordinator: boss }, failedSeat: 'coordinator', failed: boss, detail: 'boom' })
    expect(r?.step).toMatchObject({ seat: 'member', reason: 'error' })
  })
  it('GOXF #66: nobody matched → no 0-score pick', () => {
    expect(nextSeat({ ...base, seats: { coordinator: boss }, failedSeat: 'coordinator', failed: boss, detail: 'boom' })).toBeUndefined()
  })
  it('GOXF #66: login expired / rate limited / app errors say so, not 额度不足', () => {
    const auth = nextSeat({ ...base, failedSeat: 'coordinator', failed: boss, detail: '登录已过期，请重新登录' })
    expect(routeLineText(auth!.step)).toBe('总控 @总控 登录过期，改由备用总控 @备用')
    const rate = nextSeat({ ...base, failedSeat: 'coordinator', failed: boss, detail: '429 Too Many Requests' })
    expect(routeLineText(rate!.step)).toContain('被限流')
    const app = nextSeat({ ...base, failedSeat: 'coordinator', failed: boss, detail: '已达 8 轮上限', kind: 'app' })
    expect(app!.step.reason).toBe('error')
  })
})

describe('helpers', () => {
  it('resolveSeatIds: room pick first, 备用 never the 总控', () => {
    const exists = () => true
    expect(resolveSeatIds({ coordinatorId: 'z', backupId: 'y' }, {}, exists)).toEqual({ coordinatorId: 'z', backupId: 'y' })
    expect(resolveSeatIds({ coordinatorId: 'z', backupId: 'y' }, { coordinatorPick: { coordinatorId: 'y' } }, exists)).toEqual({ coordinatorId: 'y', backupId: undefined })
    expect(resolveSeatIds({ coordinatorId: 'gone' }, {}, (id) => id !== 'gone')).toEqual({ coordinatorId: undefined, backupId: undefined })
  })
  it('isQuotaError', () => {
    expect(isQuotaError('今日额度已用完')).toBe(true)
    expect(isQuotaError('429 Too Many Requests')).toBe(true)
    expect(isQuotaError('network error')).toBe(false)
    expect(isQuotaError('已达 8 轮上限，待回复：@Muse')).toBe(false)
    expect(isQuotaError('消息长度超出上限')).toBe(false)
  })
  it('older messages keep their #48 line', () => {
    expect(messageRouteSteps({ routedTo: { botId: 'a', name: '码农', words: ['码农', '代码'] } }).map(routeLineText)).toEqual(['由 码农 回答 · 匹配「代码」'])
  })
})

describe('GOXF #70: who answers', () => {
  it('weak many-words do not hide a clear pick', () => {
    expect(route('你们谁能改 React 前端的 bug')).toMatchObject({ kind: 'members', members: [coder] })
  })
  it('strong many-words still go to the 总控', () => {
    expect(route('大家分别说一下 React 前端的 bug')).toEqual({ kind: 'coordinator', reason: 'multi' })
  })
  it('weak many-words with no pick mean many', () => {
    expect(route('你们一起看看这个')).toEqual({ kind: 'coordinator', reason: 'multi' })
  })
  it('简单派人: @ and quotes as before, anything else to the 总控 without scoring', () => {
    expect(route('帮我改 React 前端 bug', { simple: true })).toEqual({ kind: 'coordinator', reason: 'unnamed' })
    expect(route('@文案 写个标题', { simple: true })).toMatchObject({ kind: 'members', members: [writer] })
    expect(route('看看这条', { simple: true, references: [{ fromBotId: 'b', label: '引用 文案：…' } as never] })).toMatchObject({ kind: 'members', members: [writer] })
    expect(route('帮我改 bug', { simple: true, seats: {} })).toEqual({ kind: 'none' })
  })
  it('several members @-ed in one message each answer only their part', () => {
    const room = { id: 'r', title: 't', brief: '', members: [coder, writer], mode: 'auto', limit: 8, messages: [] } as unknown as CollabRoom
    const both = { id: 'q', author: 'User', text: '@码农 改 bug，@文案 写标题', createdAt: 0 }
    expect(turnPrompt({ ...room, messages: [both] }, coder, both)).toContain('Answer only the part that is for you')
    const one = { ...both, id: 'q2', text: '@码农 改 bug' }
    expect(turnPrompt({ ...room, messages: [one] }, coder, one)).not.toContain('Answer only the part that is for you')
  })
})
