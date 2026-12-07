/**
 * GOXF #96 MCP 控制: settings, token, 「每条先问我」 confirmations, connected AIs and the 50-line log.
 * No network here (see mcpHttp.ts / mcpPhoneRoutes.ts); time and timers are injectable for tests.
 * The token is never logged; on disk it is only stored sealed (safeStorage, see mcpStore.ts).
 */
import { randomUUID } from 'node:crypto'
import {
  MCP_CONFIRM_TTL_MS,
  MCP_DEFAULT_SETTINGS,
  MCP_LOG_MAX,
  MCP_QUIET_MS,
  applyMcpPatch,
  phoneMayApply,
  type McpActionKind,
  type McpApprovedBy,
  type McpClientView,
  type McpDecider,
  type McpDecisionRecord,
  type McpLogEntry,
  type McpPendingConfirm,
  type McpSettings,
  type McpSettingsPatch,
  type McpView
} from '@shared/mobileSyncMcp'
import { generateRandomToken, safeEqualText, sha256Hex } from '../mobileSyncCrypto'

const MAX_STALE = 5
const MAX_DECISIONS = 200
const MAX_CLIENTS = 8
const MAX_PENDING = 20

export interface McpPersisted {
  settings: McpSettings
  /** safeStorage-sealed token (base64); absent when the keychain is unavailable. */
  sealedToken?: string
  /** sha256 of replaced tokens, to tell 「旧口令」 from random guesses. */
  staleHashes: string[]
  log: McpLogEntry[]
}

export interface McpControlDeps {
  read?: () => McpPersisted | null
  write?: (data: McpPersisted) => void
  /** null when sealing is not possible: the token then lives in memory only. */
  seal?: (token: string) => string | null
  open?: (sealed: string) => string | null
  onChange?: () => void
  now?: () => number
  confirmTtlMs?: number
}

export type McpAuth = 'ok' | 'stale' | 'bad'

export interface McpConfirmAsk {
  client: string
  kind: McpActionKind
  botId: string
  botName: string
  sessionId?: string
  sessionTitle?: string
  text: string
}

export type McpConfirmOutcome = { allow: true; approvedBy: McpApprovedBy } | { allow: false; by: McpDecider }

interface Waiting {
  view: McpPendingConfirm
  quietKey: string
  timer: ReturnType<typeof setTimeout>
  resolve: (outcome: McpConfirmOutcome) => void
}

export class McpControl {
  private settings: McpSettings
  private token: string
  private tokenPersisted = false
  private staleHashes: string[]
  private log: McpLogEntry[]
  private staleToken?: { count: number; lastAt: number }
  private lastFailure?: McpView['lastFailure']
  private readonly clients = new Map<string, McpClientView>()
  private readonly waiting = new Map<string, Waiting>()
  private readonly decisions = new Map<string, McpDecisionRecord>()
  private readonly quiet = new Map<string, number>()
  private readonly now: () => number

  constructor(private readonly deps: McpControlDeps = {}) {
    this.now = deps.now ?? Date.now
    const saved = safeRead(deps.read)
    this.settings = saved?.settings ? applyMcpPatch(MCP_DEFAULT_SETTINGS, saved.settings) : { ...MCP_DEFAULT_SETTINGS }
    this.staleHashes = Array.isArray(saved?.staleHashes) ? saved.staleHashes.slice(-MAX_STALE) : []
    this.log = Array.isArray(saved?.log) ? saved.log.slice(-MCP_LOG_MAX) : []
    const opened = saved?.sealedToken ? deps.open?.(saved.sealedToken) ?? null : null
    this.token = opened ?? newToken()
    if (opened) this.tokenPersisted = true
    else this.persist()
  }

  getSettings(): McpSettings {
    return { ...this.settings }
  }

  /** The plain token, only for 「复制」 (desktop clipboard, or an authenticated paired phone). */
  revealToken(): string {
    return this.token
  }

  view(): Omit<McpView, 'addresses' | 'relayOk'> {
    return {
      settings: this.getSettings(),
      tokenTail: this.token.slice(-4),
      tokenPersisted: this.tokenPersisted,
      clients: [...this.clients.values()].sort((a, b) => b.lastSeenAt - a.lastSeenAt),
      log: [...this.log].reverse(),
      pending: [...this.waiting.values()].map((w) => w.view),
      ...(this.staleToken ? { staleToken: { ...this.staleToken } } : {}),
      ...(this.lastFailure ? { lastFailure: { ...this.lastFailure } } : {})
    }
  }

  /** Phones may only lower (phoneMayApply); the desktop may do anything. */
  update(patch: McpSettingsPatch, from: 'phone' | 'desktop'): { ok: true; settings: McpSettings } | { ok: false; message: string } {
    if (from === 'phone') {
      const refusal = phoneMayApply(this.settings, patch)
      if (refusal) return { ok: false, message: refusal }
    }
    const next = applyMcpPatch(this.settings, patch)
    const wasOn = this.settings.enabled
    this.settings = next
    if (wasOn && !next.enabled) this.clients.clear()
    if (!next.enabled || next.access === 'read' || !next.askEach) this.dropWaiting(next)
    this.persist()
    this.changed()
    return { ok: true, settings: this.getSettings() }
  }

  authenticate(raw: string | undefined): McpAuth {
    const clean = (raw ?? '').trim()
    if (clean && safeEqualText(clean, this.token)) return 'ok'
    if (clean && this.staleHashes.includes(sha256Hex(clean))) {
      const at = this.now()
      this.staleToken = { count: (this.staleToken?.count ?? 0) + 1, lastAt: at }
      this.addLog({ at, client: '未知 AI', text: '用旧口令连接', tag: '口令被拒', tone: 'err' })
      return 'stale'
    }
    return 'bad'
  }

  /** 换新: old token refused from now on (and shown in the log when used); connected AIs are dropped. */
  rotateToken(): void {
    this.staleHashes = [...this.staleHashes, sha256Hex(this.token)].slice(-MAX_STALE)
    this.token = newToken()
    this.staleToken = undefined
    this.clients.clear()
    this.persist()
    this.changed()
  }

  touchClient(id: string, name?: string): McpClientView | null {
    const known = this.clients.get(id)
    if (!known && !name) return null
    if (!known && this.clients.size >= MAX_CLIENTS) {
      const oldest = [...this.clients.values()].sort((a, b) => a.lastSeenAt - b.lastSeenAt)[0]
      if (oldest) this.clients.delete(oldest.id)
    }
    const view = { id, name: (name ?? known?.name ?? 'AI').slice(0, 40), lastSeenAt: this.now() }
    this.clients.set(id, view)
    if (!known) this.changed()
    return view
  }

  disconnect(id: string): boolean {
    const had = this.clients.delete(id)
    if (had) this.changed()
    return had
  }

  addLog(entry: McpLogEntry): void {
    this.log = [...this.log, entry].slice(-MCP_LOG_MAX)
    this.persist()
    this.changed()
  }

  noteFailure(client: string, botName: string, reason: string): void {
    const at = this.now()
    this.lastFailure = { client, botName, reason, at }
    this.addLog({ at, client, text: `发消息给 ${botName}`, tag: '发送失败', tone: 'err' })
  }

  /** Resolves at once when no confirmation is needed; otherwise when someone answers or the TTL runs out. */
  confirm(ask: McpConfirmAsk): Promise<McpConfirmOutcome> {
    const quietKey = `${ask.client}\n${ask.botId}\n${ask.sessionId ?? ''}`
    if (!this.settings.askEach) return Promise.resolve({ allow: true, approvedBy: 'auto' })
    const until = this.quiet.get(quietKey)
    if (until && until > this.now()) return Promise.resolve({ allow: true, approvedBy: 'auto' })
    if (this.waiting.size >= MAX_PENDING) return Promise.resolve({ allow: false, by: 'timeout' })
    const id = `mcpc_${randomUUID().replace(/-/g, '').slice(0, 16)}`
    const createdAt = this.now()
    const ttl = this.deps.confirmTtlMs ?? MCP_CONFIRM_TTL_MS
    const view: McpPendingConfirm = {
      id, client: ask.client, kind: ask.kind, botId: ask.botId, botName: ask.botName,
      ...(ask.sessionTitle ? { sessionTitle: ask.sessionTitle } : {}),
      text: ask.text.slice(0, 2000), createdAt, expiresAt: createdAt + ttl
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.decide(id, false, 'timeout'), ttl)
      timer.unref?.()
      this.waiting.set(id, { view, quietKey, timer, resolve })
      this.changed()
    })
  }

  /** First answer wins; a second answer (either side) gets the stored record back and changes nothing. */
  decide(id: string, allow: boolean, by: McpDecider, quiet = false):
    | { ok: true; already: boolean; record: McpDecisionRecord }
    | { ok: false; message: string } {
    const known = this.decisions.get(id)
    if (known) return { ok: true, already: true, record: known }
    const w = this.waiting.get(id)
    if (!w) return { ok: false, message: '这条确认已不在电脑上' }
    clearTimeout(w.timer)
    this.waiting.delete(id)
    const record: McpDecisionRecord = { allow, by, at: this.now(), quiet: allow && quiet }
    this.decisions.set(id, record)
    while (this.decisions.size > MAX_DECISIONS) {
      const first = this.decisions.keys().next().value
      if (first === undefined) break
      this.decisions.delete(first)
    }
    if (record.quiet) this.quiet.set(w.quietKey, record.at + MCP_QUIET_MS)
    w.resolve(allow && by !== 'timeout' ? { allow: true, approvedBy: by } : { allow: false, by })
    this.changed()
    return { ok: true, already: false, record }
  }

  /** Lowering the settings answers what no longer needs (or may no longer get) a confirmation. */
  private dropWaiting(next: McpSettings): void {
    const allow = next.enabled && next.access === 'send' && !next.askEach
    for (const id of [...this.waiting.keys()]) this.decide(id, allow, 'desktop')
  }

  private persist(): void {
    const sealed = this.deps.seal?.(this.token) ?? null
    this.tokenPersisted = Boolean(sealed)
    try {
      this.deps.write?.({
        settings: this.getSettings(),
        ...(sealed ? { sealedToken: sealed } : {}),
        staleHashes: this.staleHashes,
        log: this.log
      })
    } catch {
      /* disk full / read-only: settings still apply for this run */
    }
  }

  private changed(): void {
    this.deps.onChange?.()
  }
}

function newToken(): string {
  return `bkmcp_${generateRandomToken(24)}`
}

function safeRead(read: McpControlDeps['read']): McpPersisted | null {
  try {
    const raw = read?.()
    return raw && typeof raw === 'object' ? raw : null
  } catch {
    return null
  }
}
