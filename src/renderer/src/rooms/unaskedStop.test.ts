import { describe, expect, it } from 'vitest'
import { looksLikeAbort, turnErrorText } from './unaskedStop'

describe('a turn that stopped without the person pressing 停止', () => {
  it('says the platform cut it off and keeps its words', () => {
    expect(turnErrorText(new Error('Aborted'), false)).toBe('回复在平台那边被中断了（不是你点的停止）。平台原话：Aborted')
    const dom = Object.assign(new Error('DS Bot request aborted'), { name: 'AbortError' })
    expect(turnErrorText(dom, false)).toContain('平台原话：DS Bot request aborted')
    expect(turnErrorText('context canceled', false)).toContain('不是你点的停止')
  })

  it('leaves real errors and a stop the person asked for alone', () => {
    expect(turnErrorText(new Error('请先登录'), false)).toBe('请先登录')
    expect(turnErrorText(new Error('Aborted'), true)).toBe('Aborted')
    expect(looksLikeAbort(new Error('网络超时'))).toBe(false)
    expect(looksLikeAbort(new Error('abortion clinic hours'))).toBe(false)
  })
})
