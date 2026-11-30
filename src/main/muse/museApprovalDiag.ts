/**
 * GOXF 2026-11-30: a Muse site-sharing approval (允许一次 / 总是允许此站点 / 拒绝) showed in Muse's own app while
 * BotArk's approval panel stayed empty. These helpers leave a trace in perf.log (only when something changed) and
 * decide when an agent status should re-read the approvals, so the next real case shows where it came from.
 */
import { logLine } from '../goxfPerf'

const lastApprovals = new Map<string, string>()
const lastActivity = new Map<string, string>()

const short = (id: string): string => id.slice(0, 8)

/** One perf.log line per change of the approvals snapshot: top-level keys, raw vs. kept counts, a capped sample. */
export function approvalsLogLine(accountId: string, raw: unknown, pending: readonly Record<string, unknown>[]): string | undefined {
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const keys = Object.keys(root).sort().join(',')
  const sizes = Object.entries(root).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k}:${(v as unknown[]).length}`).join(',')
  const ids = pending.map((p) => String(p['id'] ?? p['approval_id'] ?? '')).join(',')
  const sig = `${keys}|${sizes}|${ids}`
  if (lastApprovals.get(accountId) === sig) return undefined
  lastApprovals.set(accountId, sig)
  const sample = JSON.stringify(root).replace(/\s+/g, ' ').slice(0, 800)
  return `muse-approvals ${short(accountId)} keys=${keys || '-'} arrays=${sizes || '-'} kept=${pending.length} ids=${ids || '-'} raw=${sample}`
}

export function logMuseApprovals(accountId: string, raw: unknown, pending: readonly Record<string, unknown>[]): void {
  const line = approvalsLogLine(accountId, raw, pending)
  if (line) logLine(line)
}

export function logMuseApprovalError(accountId: string, error: unknown): void {
  logLine(`muse-approvals ${short(accountId)} error ${error instanceof Error ? error.message : String(error)}`.slice(0, 400))
}

/**
 * Re-read approvals when the status names one (as before), and also whenever the status code changes: Muse's
 * site-permission wait does not always say "approval", and one GET per status change is cheap.
 */
export function activityWantsApprovals(accountId: string, code: string, text: string | undefined): boolean {
  const named = code === 'needs_approval' || /approval|confirm|permission/i.test(code) || /approval|批准|审批/i.test(text ?? '')
  const changed = lastActivity.get(accountId) !== code
  if (changed) {
    lastActivity.set(accountId, code)
    logLine(`muse-activity ${short(accountId)} code=${code || '-'} text=${(text ?? '').replace(/\s+/g, ' ').slice(0, 120)}`)
  }
  return named || (changed && Boolean(code))
}
