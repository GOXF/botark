/**
 * GOXF fork: what perf.log needs when BotArk "freezes" on a real machine.
 * - Every minute, if the main process's event loop was late by 500 ms or more, or our
 *   own JSON saves took 200 ms or more, one line with the numbers (no names, no content).
 * - If the main thread does not run for 10 s, a worker thread writes a 「stall」 line while
 *   it is still stuck (the main thread cannot), again each minute up to 5 times per stall.
 */
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { Worker } from 'node:worker_threads'
import { takeSaves, type Tally } from './goxfBlocking'

const MINUTE_MS = 60_000
const LATE_LOG_MS = 500
const SAVE_LOG_MS = 200
export const STALL_RECORD_MS = 10_000
const HEARTBEAT_MS = 500

/** The minute line, or undefined for a quiet minute. Histogram values are nanoseconds. */
export function minuteLine(loop: { max: number; p99: number; mean: number }, saves: Tally): string | undefined {
  const maxMs = Math.round(loop.max / 1e6)
  if (maxMs < LATE_LOG_MS && saves.maxMs < SAVE_LOG_MS) return undefined
  return (
    `loop max=${maxMs}ms p99=${Math.round(loop.p99 / 1e6)}ms mean=${Math.round(loop.mean / 1e6)}ms` +
    ` saves n=${saves.n} total=${Math.round(saves.ms)}ms max=${Math.round(saves.maxMs)}ms`
  )
}

/** Runs inside the worker. Kept as a string so the bundle needs no second entry. */
const WATCH_SOURCE = `
const { workerData } = require('node:worker_threads')
const { appendFileSync } = require('node:fs')
const beat = new BigInt64Array(workerData.buffer)
let stallStart = 0, recorded = 0, lastAt = 0
setInterval(() => {
  const now = Date.now()
  const last = Number(Atomics.load(beat, 0))
  const stuck = now - last
  if (stuck < ${STALL_RECORD_MS}) { stallStart = 0; recorded = 0; return }
  if (!stallStart) stallStart = last
  if (recorded >= 5 || (recorded && now - lastAt < ${MINUTE_MS})) return
  recorded++; lastAt = now
  try { appendFileSync(workerData.file, new Date(now).toISOString() + ' stall main-thread-blocked=' + Math.round(stuck / 1000) + 's record=' + recorded + '\\n') } catch {}
}, 1000)
`

export function startStallWatch(log: (line: string) => void, perfLogFile: string): void {
  const loop = monitorEventLoopDelay({ resolution: 20 })
  loop.enable()
  setInterval(() => {
    const line = minuteLine({ max: loop.max, p99: loop.percentile(99), mean: loop.mean }, takeSaves())
    loop.reset()
    if (line) log(line)
  }, MINUTE_MS).unref()

  try {
    const buffer = new SharedArrayBuffer(8)
    const beat = new BigInt64Array(buffer)
    Atomics.store(beat, 0, BigInt(Date.now()))
    setInterval(() => Atomics.store(beat, 0, BigInt(Date.now())), HEARTBEAT_MS).unref()
    const worker = new Worker(WATCH_SOURCE, { eval: true, workerData: { buffer, file: perfLogFile } })
    worker.unref()
    worker.on('error', (err) => log(`stall-watch error ${err.message}`))
  } catch (err) {
    log(`stall-watch off ${err instanceof Error ? err.message : String(err)}`)
  }
}
