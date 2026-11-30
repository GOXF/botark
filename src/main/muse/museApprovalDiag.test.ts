import { describe, expect, it, vi } from 'vitest'

const lines: string[] = []
vi.mock('../goxfPerf', () => ({ logLine: (t: string) => lines.push(t) }))
import { activityWantsApprovals, approvalsLogLine } from './museApprovalDiag'

describe('GOXF: Muse approval diagnostics', () => {
  it('logs the approvals snapshot only when it changes', () => {
    const raw = { pending: [{ approval_id: 'ap1' }], recent: [] }
    expect(approvalsLogLine('acct-1', raw, [{ id: 'ap1' }])).toMatch(/keys=pending,recent arrays=pending:1,recent:0 kept=1 ids=ap1/)
    expect(approvalsLogLine('acct-1', raw, [{ id: 'ap1' }])).toBeUndefined()
    expect(approvalsLogLine('acct-1', { pending: [] }, [])).toMatch(/kept=0 ids=-/)
  })

  it('re-reads approvals when the status names one, or when the status code changes', () => {
    expect(activityWantsApprovals('a2', 'fetching', 'Fetching mail.example.com')).toBe(true)
    expect(activityWantsApprovals('a2', 'fetching', 'Fetching mail.example.com')).toBe(false)
    expect(activityWantsApprovals('a2', 'fetching', '需要批准')).toBe(true)
    expect(activityWantsApprovals('a2', 'needs_approval', undefined)).toBe(true)
    expect(activityWantsApprovals('a2', '', undefined)).toBe(false)
    expect(lines.some((l) => l.startsWith('muse-activity a2 code=fetching'))).toBe(true)
  })
})
