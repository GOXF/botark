/**
 * GOXF: switching Hark projects. A click highlights its row at once and starts
 * loading; the list is never locked, so a later click supersedes an earlier
 * one. Only the newest request may settle the UI (clear the highlight, show an
 * error, close the menu); older results are dropped.
 */
export interface LatestGate {
  /** Starts a request and returns its token; every earlier token turns stale. */
  begin(): number
  isLatest(token: number): boolean
}

export function createLatestGate(): LatestGate {
  let seq = 0
  return {
    begin: () => ++seq,
    isLatest: (token) => token === seq
  }
}

export type LatestOutcome<T> = { stale: true } | { stale: false; ok: true; value: T } | { stale: false; ok: false; error: unknown }

/** Runs `task` under a new token; reports `stale` when a newer request began before it settled. */
export async function runLatest<T>(gate: LatestGate, task: () => Promise<T>): Promise<LatestOutcome<T>> {
  const token = gate.begin()
  try {
    const value = await task()
    return gate.isLatest(token) ? { stale: false, ok: true, value } : { stale: true }
  } catch (error) {
    return gate.isLatest(token) ? { stale: false, ok: false, error } : { stale: true }
  }
}

/** The row to highlight: the one just clicked while it loads, else the store's active session. */
export function highlightedHarkSession(pending: string | undefined, active: string | undefined): string | undefined {
  return pending ?? active
}
