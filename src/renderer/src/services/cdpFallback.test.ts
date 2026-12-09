import { describe, expect, it } from 'vitest'
import { FRESH_MS, considerCdpFallback, shouldAskCdp, type CdpCandidateReply } from './cdpFallback'

const reply = (over: Partial<CdpCandidateReply> = {}): CdpCandidateReply => ({
  platform: 'hark', accountId: 'a', sessionId: 's', messageId: 'm', text: '已生成 landing.html', mediaCount: 0, createdAt: 1_000, ...over
})

describe('shouldAskCdp (GX-021 触发条件)', () => {
  it('fresh Hark reply that names a delivered file and has none', () => {
    expect(shouldAskCdp(reply(), 2_000)).toBe(true)
  })
  it('not when the API already gave files, the platform has no module, there is no session, or it is old', () => {
    expect(shouldAskCdp(reply({ mediaCount: 1 }), 2_000)).toBe(false)
    expect(shouldAskCdp(reply({ platform: 'gemini' }), 2_000)).toBe(false)
    expect(shouldAskCdp(reply({ sessionId: undefined }), 2_000)).toBe(false)
    expect(shouldAskCdp(reply(), 1_000 + FRESH_MS)).toBe(false)
    expect(shouldAskCdp(reply({ text: '好的' }), 2_000)).toBe(false)
  })
  it('without the desktop bridge (web / tests) it is a no-op and never throws', () => {
    expect(() => considerCdpFallback(reply({ createdAt: Date.now() }), () => ({ text: 'x' }), () => { throw new Error('no') })).not.toThrow()
  })
})
