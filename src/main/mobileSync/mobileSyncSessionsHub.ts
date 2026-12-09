/**
 * GOXF #94 phone routes: past sessions (list + history pages), "phone is viewing", option picks,
 * and the first-come-first-served ledger shared with desktop clicks. Kept out of mobileSyncServer.ts.
 */
import type { MobileRelayCommand, MobileWorkspaceSnapshot } from '@shared/mobileSync'
import {
  InteractionLedger,
  MOBILE_CAP_SESSIONS,
  optionKey,
  pageHistory,
  pageSessions,
  type InteractionRecord,
  type InteractionSource,
  type MobileQuery,
  type MobileQueryResult,
  type MobileSessionSummary,
  type PhoneViewing
} from '@shared/mobileSyncSessions'
import { MOBILE_CAP_MCP } from '@shared/mobileSyncMcp'
import type { MobileSyncedMessage } from '@shared/mobileSync'

const LIST_CACHE_MS = 60_000
const MAX_ANSWER_CHARS = 2000

export interface SessionsHubDeps {
  onQuery?: (query: MobileQuery) => Promise<MobileQueryResult>
  onCommand?: (command: MobileRelayCommand) => void
  snapshot: () => MobileWorkspaceSnapshot
  /** A claim or a viewing change: refresh desktop state and tell capable phones. */
  onChange: (change: { key: string; record: InteractionRecord } | null) => void
  now?: () => number
}

export interface HubRequest {
  method: string
  pathname: string
  search: URLSearchParams
  deviceId: string
  readBody: () => Promise<Record<string, unknown>>
}

export type HubResponse = { status: number; body: Record<string, unknown> }

const notSupported: HubResponse = { status: 501, body: { ok: false, message: '电脑端这个平台还不支持在手机上切换会话' } }

export class MobileSessionsHub {
  readonly ledger: InteractionLedger
  private readonly viewing = new Map<string, PhoneViewing>()
  private readonly lists = new Map<string, { at: number; sessions: MobileSessionSummary[]; activeSessionId?: string }>()
  private readonly histories = new Map<string, { at: number; messages: MobileSyncedMessage[] }>()
  private readonly now: () => number

  constructor(private readonly deps: SessionsHubDeps) {
    this.now = deps.now ?? Date.now
    this.ledger = new InteractionLedger(this.now)
  }

  claim(key: string, answer: string, by: InteractionSource, label?: string): { won: boolean; record: InteractionRecord } {
    const result = this.ledger.claim(key, answer, by, label)
    if (result.won) this.deps.onChange({ key, record: result.record })
    return result
  }

  phoneViewing(): PhoneViewing[] {
    const seen = new Set<string>()
    return [...this.viewing.values()].filter((v) => {
      const k = `${v.botId}\n${v.sessionId}`
      return seen.has(k) ? false : (seen.add(k), true)
    })
  }

  /** '*' forgets every device (all phones revoked). */
  forgetDevice(deviceId: string): void {
    const changed = deviceId === '*' ? this.viewing.size > 0 : this.viewing.has(deviceId)
    if (deviceId === '*') this.viewing.clear()
    else this.viewing.delete(deviceId)
    if (changed) this.deps.onChange(null)
  }

  /** The snapshot a capable client gets: plus first answers and this desktop's caps. */
  decorate(snapshot: MobileWorkspaceSnapshot): MobileWorkspaceSnapshot {
    return { ...snapshot, interactions: this.ledger.view(), caps: [MOBILE_CAP_SESSIONS, MOBILE_CAP_MCP] }
  }

  /** null: not a #94 route. */
  async handle(req: HubRequest): Promise<HubResponse | null> {
    const { method, pathname, search } = req
    const list = /^\/api\/mobile\/v1\/bots\/([^/]+)\/sessions$/.exec(pathname)
    if (method === 'GET' && list) {
      const botId = decodeURIComponent(list[1]!)
      const offset = search.get('offset')
      const cached = this.lists.get(botId)
      const fresh = cached && offset && offset !== '0' && this.now() - cached.at < LIST_CACHE_MS ? cached : await this.fetchList(botId)
      if ('status' in fresh) return fresh
      const page = pageSessions(fresh.sessions, { offset, limit: search.get('limit'), q: search.get('q') })
      return { status: 200, body: { ok: true, ...page, ...(fresh.activeSessionId ? { activeSessionId: fresh.activeSessionId } : {}) } }
    }

    const history = /^\/api\/mobile\/v1\/bots\/([^/]+)\/sessions\/([^/]+)\/messages$/.exec(pathname)
    if (method === 'GET' && history) {
      const botId = decodeURIComponent(history[1]!)
      const sessionId = decodeURIComponent(history[2]!)
      const key = `${botId}\n${sessionId}`
      const before = search.get('before')
      let cached = this.histories.get(key)
      if (!cached || !before || this.now() - cached.at >= LIST_CACHE_MS) {
        const res = await this.query({ kind: 'loadSession', botId, sessionId })
        if (!res.ok) return { status: res.status, body: { ok: false, message: res.message } }
        if (!('messages' in res)) return notSupported
        cached = { at: this.now(), messages: res.messages }
        this.histories.set(key, cached)
      }
      return { status: 200, body: { ok: true, ...pageHistory(cached.messages, { before, limit: search.get('limit') }) } }
    }

    const viewing = /^\/api\/mobile\/v1\/bots\/([^/]+)\/viewing$/.exec(pathname)
    if (method === 'POST' && viewing) {
      const botId = decodeURIComponent(viewing[1]!)
      const body = await req.readBody()
      const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'].trim().slice(0, 256) : ''
      if (sessionId) this.viewing.set(req.deviceId, { botId, sessionId })
      else this.viewing.delete(req.deviceId)
      this.deps.onChange(null)
      return { status: 200, body: { ok: true } }
    }

    const option = /^\/api\/mobile\/v1\/bots\/([^/]+)\/messages\/([^/]+)\/options\/([^/]+)$/.exec(pathname)
    if (method === 'POST' && option) {
      const botId = decodeURIComponent(option[1]!)
      const messageId = decodeURIComponent(option[2]!)
      const widgetId = decodeURIComponent(option[3]!)
      const body = await req.readBody()
      const text = typeof body['text'] === 'string' ? body['text'].trim() : ''
      const index = typeof body['index'] === 'number' && Number.isInteger(body['index']) ? body['index'] : -1
      if (!text || text.length > MAX_ANSWER_CHARS) return { status: 400, body: { ok: false, message: '选项内容无效' } }
      const key = optionKey(botId, messageId, widgetId)
      const known = this.ledger.get(key)
      if (known) return { status: 200, body: { ok: true, already: true, record: known } }
      const widget = this.deps.snapshot().messages[botId]?.find((m) => m.id === messageId)?.options?.find((w) => w.widgetId === widgetId)
      if (!widget) return { status: 404, body: { ok: false, message: '这条消息的选项已不在电脑上' } }
      if (widget.selectedText) {
        // Answered on the desktop before the ledger saw it (e.g. before mobile sync started).
        const { record } = this.claim(key, widget.selectedText, 'desktop')
        return { status: 200, body: { ok: true, already: true, record } }
      }
      const { won, record } = this.claim(key, text, 'phone')
      if (won) this.deps.onCommand?.({ kind: 'pickOption', botId, messageId, widgetId, text, index })
      return { status: 200, body: { ok: true, already: !won, record } }
    }
    return null
  }

  private async fetchList(botId: string): Promise<{ sessions: MobileSessionSummary[]; activeSessionId?: string } | HubResponse> {
    const res = await this.query({ kind: 'listSessions', botId })
    if (!res.ok) return { status: res.status, body: { ok: false, message: res.message } }
    if (!('sessions' in res)) return notSupported
    const entry = { at: this.now(), sessions: res.sessions, ...(res.activeSessionId ? { activeSessionId: res.activeSessionId } : {}) }
    this.lists.set(botId, entry)
    return entry
  }

  private async query(q: MobileQuery): Promise<MobileQueryResult> {
    if (!this.deps.onQuery) return { ok: false, status: 501, message: notSupported.body['message'] as string }
    try {
      return await this.deps.onQuery(q)
    } catch {
      return { ok: false, status: 503, message: '电脑端暂时没有响应' }
    }
  }
}
