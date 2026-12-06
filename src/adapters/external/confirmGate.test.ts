import { describe, expect, it } from 'vitest'
import type { ExternalCliConfig } from '@shared/externalAgents'
import { requestExternalConfirm, setExternalConfirmHandler } from './confirmGate'

const config: ExternalCliConfig = { kind: 'cli', name: 'C', command: 'claude', args: ['-p', '{prompt}'], input: 'arg', cwd: '', timeoutMs: 1000 }

describe('confirmGate', () => {
  it('is a no-op without a UI handler (main still refuses)', () => {
    expect(requestExternalConfirm({ accountId: 'a', config })).toBeUndefined()
  })

  it('asks once per account + command line and forgets after settling', async () => {
    let asked = 0
    let release: (v: boolean) => void = () => undefined
    const off = setExternalConfirmHandler(() => { asked++; return new Promise((r) => { release = r }) })
    const one = requestExternalConfirm({ accountId: 'a', config })
    const two = requestExternalConfirm({ accountId: 'a', config })
    expect(one).toBe(two)
    expect(asked).toBe(1)
    release(true)
    expect(await one).toBe(true)
    void requestExternalConfirm({ accountId: 'a', config: { ...config, args: ['{prompt}'] } })
    expect(asked).toBe(2)
    off()
    expect(requestExternalConfirm({ accountId: 'a', config })).toBeUndefined()
  })

  it('a failing handler counts as refused', async () => {
    const off = setExternalConfirmHandler(async () => { throw new Error('boom') })
    expect(await requestExternalConfirm({ accountId: 'b', config })).toBe(false)
    off()
  })
})
