/**
 * GOXF: Dot's reply cards are not documented. Keep a local, scrubbed copy of each card's raw
 * shape (userData/logs/dot-widgets.jsonl, capped) so the card renderer can be matched to the real
 * fields later. Nothing leaves the machine; tokens, cookies and URL queries are removed.
 */
import { app } from 'electron'
import { appendFileSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { DotRoomAttachment } from './dotNormalizers'

const MAX_BYTES = 256 * 1024
const SECRET_KEY = /token|secret|password|passwd|cookie|signature|credential|otp|code_verifier/i
const seen = new Set<string>()

export function scrubDotWidget(value: unknown, depth = 0): unknown {
  if (depth > 6) return '…'
  if (typeof value === 'string') {
    const noQuery = value.replace(/(https?:\/\/[^\s?#]+)[?#]\S*/gi, '$1?…')
    return noQuery.length > 300 ? `${noQuery.slice(0, 300)}…` : noQuery
  }
  if (Array.isArray(value)) return value.slice(0, 10).map((v) => scrubDotWidget(v, depth + 1))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (k === '__dotWidget') continue
      out[k] = SECRET_KEY.test(k) ? '[removed]' : scrubDotWidget(v, depth + 1)
    }
    return out
  }
  return value
}

export function logDotWidgets(messageId: string, attachments: DotRoomAttachment[] | undefined): void {
  const widgets = attachments?.filter((a) => a.widget) ?? []
  if (!widgets.length || seen.has(messageId)) return
  seen.add(messageId)
  try {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    const file = join(dir, 'dot-widgets.jsonl')
    try {
      if (statSync(file).size > MAX_BYTES) return
    } catch {
      /* first write */
    }
    const line = JSON.stringify({ at: new Date().toISOString(), messageId, widgets: widgets.map((w) => scrubDotWidget(w.widget)) })
    appendFileSync(file, `${line}\n`)
  } catch {
    /* logging must never break a reply */
  }
}
