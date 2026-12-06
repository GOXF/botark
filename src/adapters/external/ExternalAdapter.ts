import type { ExternalBridge, ExternalErrorCode } from '@shared/externalAgents'
import { createId } from '@shared/id'
import { getBotHubBridge } from '../meta-muse/electronBridge'
import { requestExternalConfirm } from './confirmGate'
import { statusAfterSendFailure } from '../sendFailure'
import {
  AdapterError, type AdapterErrorCode, type AdapterEvent, type AdapterListener, type ConnectionStatus,
  type IncomingMessage, type OutgoingMessage, type PlatformAccount, type PlatformAdapter, type SendReceipt
} from '../types'

/** Main encodes `[external:<code>] message` so the code survives IPC. */
export function decodeExternalError(error: unknown): { code: ExternalErrorCode | 'unknown'; message: string } {
  const text = error instanceof Error ? error.message : String(error)
  const match = /\[external:([a-z-]+)\]\s*([\s\S]*)$/.exec(text)
  return match ? { code: match[1] as ExternalErrorCode, message: match[2] } : { code: 'unknown', message: text }
}

const ADAPTER_CODES: Partial<Record<ExternalErrorCode, AdapterErrorCode>> = {
  timeout: 'timeout', network: 'network', http: 'network', process: 'network',
  'needs-confirm': 'not-connected', config: 'unsupported'
}

/**
 * 外部成员: an OpenAI-compatible API or a local command, run in the main
 * process. The adapter only relays; it never sees the API key.
 */
export class ExternalAdapter implements PlatformAdapter {
  readonly id = 'external'
  readonly name = '外部成员'
  private readonly listeners = new Set<AdapterListener>()
  private readonly statuses = new Map<string, ConnectionStatus>()
  private readonly runs = new Map<string, string>()

  constructor(private readonly getApi: () => ExternalBridge | undefined = () => getBotHubBridge()?.external) {}

  private api(): ExternalBridge {
    const api = this.getApi()
    if (!api) throw new AdapterError('not-connected', '外部成员需要桌面版')
    return api
  }
  subscribe(listener: AdapterListener) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  onMessage(listener: (message: IncomingMessage) => void) {
    return this.subscribe((event) => { if (event.type === 'message') listener(event.message) })
  }
  private emit(event: AdapterEvent) {
    for (const listener of this.listeners) listener(event)
  }
  private status(accountId: string, status: ConnectionStatus, detail?: string) {
    this.statuses.set(accountId, status)
    this.emit({ type: 'status', accountId, status, detail })
    return status
  }
  getStatus(accountId: string) { return this.statuses.get(accountId) ?? 'offline' }

  async listAccounts(): Promise<PlatformAccount[]> {
    const api = this.api()
    const ids = await api.listAccounts()
    const configs = await Promise.all(ids.map((id) => api.config(id).catch(() => null)))
    return ids.map((id, i) => ({
      id, platformId: this.id, displayName: configs[i]?.name ?? this.name,
      handle: configs[i]?.kind === 'cli' ? configs[i].command : configs[i]?.kind === 'openai' ? configs[i].model : id
    }))
  }

  async connect(accountId: string): Promise<ConnectionStatus> {
    const config = await this.api().config(accountId)
    if (!config) return this.status(accountId, 'offline')
    if (config.kind === 'cli' && config.needsConfirm) return this.status(accountId, 'attention', '首次运行需确认命令')
    if (config.kind === 'openai' && !config.hasApiKey && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(config.baseUrl)) {
      return this.status(accountId, 'attention', '缺少 API Key')
    }
    return this.status(accountId, [...this.runs.values()].includes(accountId) ? 'busy' : 'online')
  }

  async disconnect(accountId: string) {
    this.status(accountId, 'offline')
    await Promise.all([...this.runs].filter(([, owner]) => owner === accountId)
      .map(([requestId]) => this.api().cancel(accountId, requestId).catch(() => undefined)))
  }

  /** A CLI member's first run (or a changed command line) waits for the user's 允许 in the UI. */
  private async confirmFirstRun(api: ExternalBridge, accountId: string): Promise<void> {
    const config = await api.config(accountId).catch(() => null)
    if (config?.kind !== 'cli' || !config.needsConfirm) return
    const asked = requestExternalConfirm({ accountId, config })
    if (!asked) return
    if (await asked) return
    this.status(accountId, 'attention', '首次运行需确认命令')
    throw new AdapterError('not-connected', '你拒绝了运行这个本地命令，这一轮已跳过')
  }

  async sendMessage(input: OutgoingMessage): Promise<SendReceipt> {
    const { accountId, conversationId, signal } = input
    signal?.throwIfAborted()
    const api = this.api()
    await this.confirmFirstRun(api, accountId)
    signal?.throwIfAborted()
    const requestId = createId('external')
    let accepted = false
    let acceptedAt = 0
    let sessionId = input.sessionId
    const accept = (sid?: string) => {
      if (sid) sessionId = sid
      if (accepted) return
      accepted = true
      acceptedAt = Date.now()
      input.onAccepted?.(sid)
    }
    const off = api.onEvent((event) => {
      if (event.requestId !== requestId || event.accountId !== accountId || signal?.aborted) return
      accept(event.sessionId)
      if (event.type === 'progress') {
        this.emit({ type: 'message_delta', accountId, sessionId, conversationId, messageId: requestId, text: event.text })
      }
    })
    const abort = () => { void api.cancel(accountId, requestId).catch(() => undefined) }
    signal?.addEventListener('abort', abort, { once: true })
    this.runs.set(requestId, accountId)
    this.status(accountId, 'busy')
    this.emit({ type: 'typing', accountId, sessionId, conversationId, isTyping: true })
    let settled: ConnectionStatus = 'online'
    try {
      const result = await api.chat({
        accountId, requestId, conversationId, sessionId, workspaceScope: input.workspaceScope, text: input.text
      })
      signal?.throwIfAborted()
      accept(result.sessionId)
      sessionId = result.sessionId
      this.emit({ type: 'message', message: {
        accountId, sessionId, conversationId, id: result.messageId, text: result.text, createdAt: result.createdAt
      } })
      return { messageId: requestId, sessionId, acceptedAt }
    } catch (error) {
      signal?.throwIfAborted()
      const { code, message } = decodeExternalError(error)
      const failure = new AdapterError(code === 'unknown' ? 'network' : ADAPTER_CODES[code] ?? 'network', message)
      // A timeout or a failed command must not lock the composer; only a missing confirmation asks for attention.
      settled = code === 'needs-confirm' ? 'attention' : statusAfterSendFailure(failure)
      if (accepted) throw new AdapterError('no-reply', message)
      throw failure
    } finally {
      off()
      signal?.removeEventListener('abort', abort)
      this.runs.delete(requestId)
      this.emit({ type: 'typing', accountId, sessionId, conversationId, isTyping: false })
      if (this.getStatus(accountId) !== 'offline') {
        this.status(accountId, [...this.runs.values()].includes(accountId) ? 'busy' : settled)
      }
    }
  }
}

export function createExternalAdapter(): ExternalAdapter {
  return new ExternalAdapter()
}
