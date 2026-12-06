import { expect, it } from 'vitest'
import { AdapterError } from '@adapters/types'
import { failedSendKind, failureKind, roomFailureNotice } from './roomDeliveryKind'

it('calls a send uncertain only when it may have gone out', () => {
  expect(failedSendKind(new AdapterError('not-connected', 'x'))).toBe('not-sent')
  expect(failedSendKind(new AdapterError('unknown-account', 'x'))).toBe('not-sent')
  expect(failedSendKind(new AdapterError('unsupported', 'x'))).toBe('not-sent')
  expect(failedSendKind(new AdapterError('timeout', 'x'))).toBe('uncertain')
  expect(failedSendKind(new AdapterError('network', 'x'))).toBe('uncertain')
  expect(failedSendKind(new Error('request aborted'))).toBe('uncertain')
  expect(failedSendKind(new Error('Hark 发送超时，消息可能已经送达'))).toBe('uncertain')
  expect(failedSendKind(new Error('socket hang up'))).toBe('uncertain')
  expect(failedSendKind(new Error('HTTP 401 未登录'))).toBe('not-sent')
})

it('writes one notice per kind, and still takes the old boolean', () => {
  expect(roomFailureNotice('Dot', 'received')).toBe('Dot 已收到消息，本轮还没有回复。')
  expect(roomFailureNotice('Dot', 'uncertain')).toBe('Dot 本轮可能已送达，未确认。')
  expect(roomFailureNotice('Dot', 'not-sent')).toBe('Dot 本轮未送达。')
  expect(roomFailureNotice('Dot', true)).toBe('Dot 已收到消息，本轮还没有回复。')
  expect(roomFailureNotice('Dot', false)).toBe('Dot 本轮未送达。')
})

it('reads failures saved before the uncertain mark', () => {
  expect(failureKind({ error: '已送达，但没有收到回复' }, '已送达，但没有收到回复')).toBe('received')
  expect(failureKind({ error: 'offline' }, '')).toBe('not-sent')
  expect(failureKind({ error: 'x', delivered: true }, '')).toBe('received')
  expect(failureKind({ error: 'x', delivered: false, uncertain: true }, '')).toBe('uncertain')
})
