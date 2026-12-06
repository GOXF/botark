import { describe, expect, it } from 'vitest'
import { hasMobileCap, legacyMobileSnapshot, MOBILE_CAP_OPEN_PLATFORMS, type MobileWorkspaceSnapshot } from './mobileSync'

const bot = (id: string, platformId: 'gemini' | 'external' | 'grok') => ({
  id, platformId, name: id, groupId: 'g', activeAccountId: `acc_${id}`, lastActivityAt: 0
})
const acc = (id: string, platformId: 'gemini' | 'external' | 'grok') => ({
  id, platformId, displayName: id, handle: '', status: 'online' as const
})

describe('legacyMobileSnapshot', () => {
  const snap: MobileWorkspaceSnapshot = {
    version: 1, updatedAtMs: 0, hostName: 'h', selectedBotId: 'gem',
    groups: [],
    bots: [bot('gem', 'gemini'), bot('ext', 'external'), bot('grk', 'grok')],
    accounts: { acc_gem: acc('acc_gem', 'gemini'), acc_ext: acc('acc_ext', 'external'), acc_grk: acc('acc_grk', 'grok') },
    messages: { gem: [], ext: [], grk: [] },
    approvals: {}
  }

  it('hides gemini and external from clients with closed platform enums', () => {
    const legacy = legacyMobileSnapshot(snap)
    expect(legacy.bots.map((b) => b.id)).toEqual(['grk'])
    expect(Object.keys(legacy.accounts)).toEqual(['acc_grk'])
    expect(Object.keys(legacy.messages)).toEqual(['grk'])
    expect(legacy.selectedBotId).toBeNull()
  })

  it('returns the same object when nothing needs hiding', () => {
    const plain = { ...snap, bots: [bot('grk', 'grok')], accounts: { acc_grk: acc('acc_grk', 'grok') } }
    expect(legacyMobileSnapshot(plain)).toBe(plain)
  })

  it('reads the capability list', () => {
    expect(hasMobileCap('rooms, open-platforms', MOBILE_CAP_OPEN_PLATFORMS)).toBe(true)
    expect(hasMobileCap(['x', 'open-platforms'], MOBILE_CAP_OPEN_PLATFORMS)).toBe(true)
    expect(hasMobileCap(undefined, MOBILE_CAP_OPEN_PLATFORMS)).toBe(false)
    expect(hasMobileCap('open-platforms-v2', MOBILE_CAP_OPEN_PLATFORMS)).toBe(false)
  })
})
