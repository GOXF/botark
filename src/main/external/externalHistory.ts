import { randomUUID } from 'node:crypto'
import type { ChatMessage } from './openaiClient'

/**
 * Per-session chat history for OpenAI-compatible members. The room sends only
 * what is new since the member's cursor once a session exists, so main keeps
 * the earlier turns here. Pure: persistence is injected.
 */
export interface HistoryThread {
  accountId: string
  updatedAt: number
  messages: ChatMessage[]
}
export type HistorySnapshot = Record<string, HistoryThread>

export const MAX_THREAD_MESSAGES = 60
export const MAX_THREAD_CHARS = 200_000
export const MAX_THREADS = 300

export class ExternalHistory {
  private readonly threads = new Map<string, HistoryThread>()

  constructor(
    snapshot: HistorySnapshot = {},
    private readonly persist: (snapshot: HistorySnapshot) => void = () => undefined
  ) {
    for (const [id, thread] of Object.entries(snapshot)) {
      if (thread && typeof thread.accountId === 'string' && Array.isArray(thread.messages)) this.threads.set(id, thread)
    }
  }

  /** Existing thread for this account, or a new id when missing / foreign. */
  open(accountId: string, sessionId: string | undefined): { sessionId: string; messages: ChatMessage[]; fresh: boolean } {
    const thread = sessionId ? this.threads.get(sessionId) : undefined
    if (sessionId && thread && thread.accountId === accountId) {
      return { sessionId, messages: [...thread.messages], fresh: false }
    }
    return { sessionId: randomUUID(), messages: [], fresh: true }
  }

  /** Commit a finished turn (user + assistant together, never a half turn). */
  append(accountId: string, sessionId: string, turn: ChatMessage[], now = Date.now()): void {
    const prev = this.threads.get(sessionId)
    const messages = trimThread([...(prev?.accountId === accountId ? prev.messages : []), ...turn])
    this.threads.delete(sessionId)
    this.threads.set(sessionId, { accountId, updatedAt: now, messages })
    while (this.threads.size > MAX_THREADS) this.threads.delete(this.threads.keys().next().value!)
    this.persist(this.snapshot())
  }

  dropAccount(accountId: string): void {
    for (const [id, thread] of this.threads) if (accountId === '*' || thread.accountId === accountId) this.threads.delete(id)
    this.persist(this.snapshot())
  }

  snapshot(): HistorySnapshot {
    return Object.fromEntries(this.threads)
  }
}

/** Drop the oldest messages (in user/assistant pairs) past the caps. */
export function trimThread(messages: ChatMessage[]): ChatMessage[] {
  let out = messages.slice(-MAX_THREAD_MESSAGES)
  let chars = out.reduce((n, m) => n + m.content.length, 0)
  while (out.length > 2 && chars > MAX_THREAD_CHARS) {
    chars -= out[0].content.length
    out = out.slice(1)
  }
  while (out.length && out[0].role === 'assistant') out = out.slice(1)
  return out
}

/** System prompt + history + this turn. */
export function buildMessages(systemPrompt: string, history: ChatMessage[], text: string): ChatMessage[] {
  return [
    ...(systemPrompt.trim() ? [{ role: 'system' as const, content: systemPrompt }] : []),
    ...history,
    { role: 'user' as const, content: text }
  ]
}
