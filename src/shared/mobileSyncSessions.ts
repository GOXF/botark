/**
 * GOXF #94: past sessions, option buttons and interactive cards for phones.
 * Everything here is optional on the wire: a client without MOBILE_CAP_SESSIONS never sees it,
 * and older desktops simply don't send it (phones then hide the entry points).
 */
import type { MobileSyncedMessage, MobileWorkspaceSnapshot } from './mobileSync'

/** Clients that understand sessions / options / cards / interactions send this capability. */
export const MOBILE_CAP_SESSIONS = 'sessions-widgets'

export const SESSION_PAGE_DEFAULT = 20
export const SESSION_PAGE_MAX = 50
export const HISTORY_PAGE_DEFAULT = 40
export const HISTORY_PAGE_MAX = 100

export interface MobileSessionSummary {
  id: string
  title: string
  updatedAt: number
  preview?: string
  messageCount?: number
}

/** An option widget as phones see it (desktop: ChatOptionWidget). */
export interface MobileSyncedOption {
  widgetId: string
  options: string[]
  selectedText?: string
  customInputPlaceholder?: string
}

/** A read-only progress card (desktop session_card); the live view stays on the computer. */
export interface MobileSyncedCard {
  widgetId: string
  kind: 'progress'
  title: string
  subtitle?: string
  status?: string
}

export type InteractionSource = 'phone' | 'desktop'

/** First answer to an option / approval; later clicks get this back instead of running again. */
export interface InteractionRecord {
  answer: string
  by: InteractionSource
  at: number
  /** What was answered (approval title), for the one-line result. */
  label?: string
}

export interface PhoneViewing {
  botId: string
  sessionId: string
}

export type MobileQuery =
  | { kind: 'listSessions'; botId: string }
  | { kind: 'loadSession'; botId: string; sessionId: string }

export type MobileQueryResult =
  | { ok: true; sessions: MobileSessionSummary[]; activeSessionId?: string }
  | { ok: true; messages: MobileSyncedMessage[] }
  | { ok: false; status: 404 | 501 | 503; message: string }

export function optionKey(botId: string, messageId: string, widgetId: string): string {
  return `opt:${botId}:${messageId}:${widgetId}`
}

export function approvalKey(accountId: string, approvalId: string): string {
  return `apv:${accountId}:${approvalId}`
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : typeof raw === 'number' ? raw : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback
}

/** Newest first, filtered by title, then one page. `nextOffset` is null on the last page. */
export function pageSessions(
  list: MobileSessionSummary[],
  params: { offset?: unknown; limit?: unknown; q?: unknown }
): { sessions: MobileSessionSummary[]; total: number; nextOffset: number | null } {
  const q = typeof params.q === 'string' ? params.q.trim().toLowerCase() : ''
  const sorted = [...list].sort((a, b) => b.updatedAt - a.updatedAt)
  const hits = q ? sorted.filter((s) => s.title.toLowerCase().includes(q)) : sorted
  const offset = clampInt(params.offset, 0, 0, hits.length)
  const limit = clampInt(params.limit, SESSION_PAGE_DEFAULT, 1, SESSION_PAGE_MAX)
  const end = Math.min(hits.length, offset + limit)
  return { sessions: hits.slice(offset, end), total: hits.length, nextOffset: end < hits.length ? end : null }
}

/** The page of history that ends before `before` (default: the newest). `start` > 0 means older ones remain. */
export function pageHistory(
  list: MobileSyncedMessage[],
  params: { before?: unknown; limit?: unknown }
): { messages: MobileSyncedMessage[]; start: number; total: number } {
  const before = clampInt(params.before, list.length, 0, list.length)
  const limit = clampInt(params.limit, HISTORY_PAGE_DEFAULT, 1, HISTORY_PAGE_MAX)
  const start = Math.max(0, before - limit)
  return { messages: list.slice(start, before), start, total: list.length }
}

/** What a client without MOBILE_CAP_SESSIONS gets: the snapshot exactly as before #94. */
export function withoutSessionsWidgets(snapshot: MobileWorkspaceSnapshot): MobileWorkspaceSnapshot {
  const { interactions: _i, caps: _c, ...rest } = snapshot
  let touched = _i !== undefined || _c !== undefined
  const messages: MobileWorkspaceSnapshot['messages'] = {}
  for (const [botId, list] of Object.entries(snapshot.messages)) {
    messages[botId] = list.map((m) => {
      if (m.options === undefined && m.cards === undefined) return m
      touched = true
      const { options: _o, cards: _k, ...plain } = m
      return plain
    })
  }
  return touched ? { ...rest, messages } : snapshot
}

const MAX_INTERACTIONS = 500

/**
 * First-come-first-served answers. Both the phone (HTTP) and the desktop (IPC) claim here before
 * running anything, so whoever is first wins and the other side gets the stored answer back.
 */
export class InteractionLedger {
  private readonly records = new Map<string, InteractionRecord>()

  constructor(private readonly now: () => number = Date.now) {}

  claim(key: string, answer: string, by: InteractionSource, label?: string): { won: boolean; record: InteractionRecord } {
    const existing = this.records.get(key)
    if (existing) return { won: false, record: existing }
    const record: InteractionRecord = { answer, by, at: this.now(), ...(label ? { label } : {}) }
    this.records.set(key, record)
    while (this.records.size > MAX_INTERACTIONS) {
      const oldest = this.records.keys().next().value
      if (oldest === undefined) break
      this.records.delete(oldest)
    }
    return { won: true, record }
  }

  get(key: string): InteractionRecord | undefined {
    return this.records.get(key)
  }

  view(): Record<string, InteractionRecord> {
    return Object.fromEntries(this.records)
  }
}
