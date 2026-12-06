import { describe, expect, it } from 'vitest'
import { AdapterError } from '@adapters/types'
import { classifyFailure, failureAdvice, failureKindOf, retryable } from './failureKind'

describe('classifyFailure', () => {
  it.each([
    ['今日额度已用完', 'quota'], ['You have reached your usage limit', 'quota'], ['out of credits', 'quota'], ['本周对话次数已达上限', 'quota'],
    ['429 Too Many Requests', 'rate-limit'], ['请求过于频繁，请稍后再试', 'rate-limit'], ['rate limited', 'rate-limit'],
    ['登录已过期，请重新登录', 'auth'], ['401 Unauthorized', 'auth'], ['Session expired', 'auth'], ['未登录', 'auth'],
    ['账号已被封禁', 'restricted'], ['403 Forbidden', 'restricted'], ['Not available in your country', 'restricted'],
    ['请求超时', 'transient'], ['502 Bad Gateway', 'transient'], ['fetch failed', 'transient'], ['网络连接失败', 'transient'],
    ['something odd', 'unknown'], ['', 'unknown']
  ] as const)('%s → %s', (text, kind) => {
    expect(classifyFailure(text)).toBe(kind)
  })
  it('本应用自己的报错不算额度', () => {
    expect(classifyFailure('已达 8 轮上限，待回复：@Muse', 'app')).toBe('app')
    expect(classifyFailure('已达 8 轮上限，待回复：@Muse')).not.toBe('quota')
    expect(classifyFailure('消息长度超出上限')).not.toBe('quota')
    expect(classifyFailure('上传文件超出限额')).not.toBe('quota')
  })
  it('AdapterError 按 code 判定，不看文字', () => {
    expect(failureKindOf(new AdapterError('timeout', '额度不足'))).toBe('transient')
    // network 错误里包着平台原话（Cue、Antigravity 等）：额度、限流、登录、受限照原话认，其余算临时错误
    expect(failureKindOf(new AdapterError('network', 'You have reached your usage limit'))).toBe('quota')
    expect(failureKindOf(new AdapterError('network', '请求过于频繁，请稍后再试'))).toBe('rate-limit')
    expect(failureKindOf(new AdapterError('network', 'Aborted'))).toBe('transient')
    expect(failureKindOf(new AdapterError('network', '服务器错误 500'))).toBe('transient')
    expect(failureKindOf(new AdapterError('no-reply', 'quota'))).toBe('app')
    expect(failureKindOf(new AdapterError('not-connected', 'x'))).toBe('auth')
    expect(failureKindOf(new Error('Session expired'))).toBe('auth')
  })
  it('retryable：只有临时错误 / 限流，且还没输出', () => {
    expect(retryable('transient', true)).toBe(false)
    expect(retryable('rate-limit', false)).toBe(true)
    expect(retryable('transient', false)).toBe(true)
    expect(retryable('auth', false)).toBe(false)
    expect(retryable('quota', false)).toBe(false)
  })
  it('处理建议', () => {
    expect(failureAdvice('auth')).toContain('重新登录')
    expect(failureAdvice('app')).toBeUndefined()
  })
})
