import { describe, expect, it } from 'vitest'
import type { RoomMessage } from './model'
import { deliveryFailureText, failureAction, failureNoticeText, failureTone, latestMemberFailures } from './memberFailure'

const human = (id: string, failures?: RoomMessage['failures']): RoomMessage => ({ id, author: 'You', text: 'hi', ...(failures ? { failures } : {}) })
const reply = (id: string, botId: string): RoomMessage => ({ id, author: botId, authorBotId: botId, text: 'ok' })
const notice = (id: string): RoomMessage => ({ id, author: 'BotArk', notice: true, text: 'x 本轮未送达。' })

describe('latestMemberFailures', () => {
  it('keeps the latest failure per member', () => {
    const messages = [
      human('m1', [{ botId: 'a', name: 'A', error: 'quota raw', kind: 'quota', noticeId: 'n1' }]),
      notice('n1'),
      human('m2', [{ botId: 'a', name: 'A', error: '401', kind: 'auth', noticeId: 'n2' }, { botId: 'b', name: 'B', error: 'timeout', kind: 'transient', delivered: true }]),
      notice('n2')
    ]
    const result = latestMemberFailures(messages)
    expect(result.a).toEqual({ kind: 'auth', messageId: 'm2', delivered: false, error: '401' })
    expect(result.b).toEqual({ kind: 'transient', messageId: 'm2', delivered: true, error: 'timeout' })
  })

  it('clears once the member replies after the failure', () => {
    const messages = [
      human('m1', [{ botId: 'a', name: 'A', error: '429', kind: 'rate-limit', noticeId: 'n1' }]),
      notice('n1'),
      human('m2'),
      reply('r2', 'a')
    ]
    expect(latestMemberFailures(messages)).toEqual({})
  })

  it('a reply before the failure notice does not clear it', () => {
    const messages = [
      human('m1', [{ botId: 'a', name: 'A', error: '502', kind: 'transient', noticeId: 'n1' }]),
      reply('r1', 'a'),
      notice('n1')
    ]
    expect(latestMemberFailures(messages).a?.kind).toBe('transient')
  })

  it('a notice by the member does not count as a reply', () => {
    const messages = [
      human('m1', [{ botId: 'a', name: 'A', error: '502', kind: 'transient' }]),
      { ...reply('x', 'a'), notice: true }
    ]
    expect(latestMemberFailures(messages).a?.kind).toBe('transient')
  })

  it('skips failures from before #66 (no kind)', () => {
    expect(latestMemberFailures([human('m1', [{ botId: 'a', name: 'A', error: 'boom' }])])).toEqual({})
  })
})

describe('failure actions and tones', () => {
  it('only auth and transient get a button', () => {
    expect(failureAction('auth')).toBe('login')
    expect(failureAction('transient')).toBe('retry')
    for (const kind of ['quota', 'rate-limit', 'restricted', 'app', 'unknown'] as const) expect(failureAction(kind)).toBeUndefined()
  })
  it('tones', () => {
    expect(failureTone('quota')).toBe('warn')
    expect(failureTone('rate-limit')).toBe('warn')
    expect(failureTone('auth')).toBe('bad')
    expect(failureTone('transient')).toBe('neutral')
    expect(failureTone('unknown')).toBe('neutral')
  })
})

describe('whitelisted texts', () => {
  it('never carries the raw error', () => {
    expect(deliveryFailureText({ kind: 'auth', delivered: false })).toBe('未送达：登录过期')
    expect(deliveryFailureText({ kind: 'transient', delivered: true })).toBe('已送达，但没有回复（网络或平台临时出错）')
    expect(deliveryFailureText({ kind: 'transient', delivered: true, noReply: true })).toBe('已送达，但没有收到回复')
    expect(deliveryFailureText({ kind: 'app', delivered: false })).toBe('未送达')
    expect(deliveryFailureText({ delivered: true })).toBe('已送达，但没有收到回复')
  })
  it('notice line', () => {
    expect(failureNoticeText('主编', 'transient', false)).toBe('@主编 网络或平台临时出错，还没收到回复。')
    expect(failureNoticeText('文案', 'quota', true)).toBe('@文案 额度不足，已收到消息，还没有回复。')
    expect(failureNoticeText('x', 'app', false)).toBeUndefined()
    expect(failureNoticeText('x', undefined, false)).toBeUndefined()
  })
})
