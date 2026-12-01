/**
 * GOXF fork: time the synchronous saves the main process does, so perf.log can say
 * whether a stall was our own disk writes. No Electron import: jsonFile uses it in tests too.
 */
export interface Tally {
  n: number
  ms: number
  maxMs: number
}

let saves: Tally = { n: 0, ms: 0, maxMs: 0 }

export function noteSave(ms: number): void {
  saves.n += 1
  saves.ms += ms
  if (ms > saves.maxMs) saves.maxMs = ms
}

/** The saves since the last call, then starts a new tally. */
export function takeSaves(): Tally {
  const out = saves
  saves = { n: 0, ms: 0, maxMs: 0 }
  return out
}
