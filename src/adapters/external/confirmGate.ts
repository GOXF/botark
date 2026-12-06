import { cliFingerprint, type ExternalCliConfig } from '@shared/externalAgents'

/**
 * GOXF 外部成员: first-run approval of a local command, asked in the UI.
 *
 * The renderer mounts one host that registers a handler; the adapter asks
 * before running a CLI member whose command line is not yet approved. The
 * handler itself records the approval in main (confirmCommand) and resolves
 * true; false = the user refused, this turn is skipped. With no handler
 * mounted (tests, headless) the gate is a no-op and main still refuses with
 * `needs-confirm`, so the safety rule never depends on the UI being there.
 */
export interface ExternalConfirmRequest {
  accountId: string
  config: ExternalCliConfig
}

export type ExternalConfirmHandler = (request: ExternalConfirmRequest) => Promise<boolean>

let handler: ExternalConfirmHandler | undefined
const pending = new Map<string, Promise<boolean>>()

export function setExternalConfirmHandler(next: ExternalConfirmHandler): () => void {
  handler = next
  return () => {
    if (handler === next) handler = undefined
  }
}

/**
 * Ask once per account + command line: several room turns that hit the same
 * member at once share one prompt. `undefined` = no UI to ask.
 */
export function requestExternalConfirm(request: ExternalConfirmRequest): Promise<boolean> | undefined {
  const current = handler
  if (!current) return undefined
  const key = `${request.accountId}:${cliFingerprint(request.config)}`
  const existing = pending.get(key)
  if (existing) return existing
  const asked = current(request).catch(() => false).finally(() => pending.delete(key))
  pending.set(key, asked)
  return asked
}
