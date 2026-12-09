import { createId } from '@shared/id'
import {
  AdapterError,
  type AdapterEvent,
  type AdapterListener,
  type ConnectionStatus,
  type IncomingMessage,
  type MuseMediaPart,
  type OutgoingMessage,
  type PlatformAccount,
  type PlatformAdapter,
  type PlatformId,
  type SendReceipt,
  type Unsubscribe
} from '../types'

/**
 * GOXF fork: a scripted platform for acceptance runs on the cloud machine
 * (scripts/goxf-fixture.mjs). Each account answers from its own queue of steps,
 * in order, so a group-chat run is the same every time. Only switched on by
 * localStorage BOTARK_FAKE_SCRIPT together with the e2e flag; never in a normal app.
 */
export type FakeStep =
  /** Reply with this text (may contain [FINAL] or @someone). */
  | { kind?: 'reply'; text: string; delayMs?: number; /** GOXF #83: files the reply carries. */ media?: MuseMediaPart[] }
  /** Take the message, stay quiet for delayMs, then report no reply (as a real platform's wait running out). */
  | { kind: 'silent'; delayMs?: number }
  /** The platform ends the turn by itself with these words (not the person's 停止). */
  | { kind: 'abort'; text?: string; delayMs?: number }
  /** The send fails before the platform takes it. */
  | { kind: 'error'; text: string; delayMs?: number }
  /** The send goes out but times out before the platform confirms it; `text`, if any, arrives later as a late reply. */
  | { kind: 'lost'; text?: string; delayMs?: number; lateMs?: number }
  /** GOXF #82: report no reply after delayMs, then send this text lateMs later (a reply that comes back late). */
  | { kind: 'late'; text: string; delayMs?: number; lateMs?: number }

export interface FakeAccount {
  id: string
  displayName: string
  steps: FakeStep[]
}

export interface FakeScript {
  platform?: PlatformId
  accounts: FakeAccount[]
}

export const FAKE_SCRIPT_KEY = 'BOTARK_FAKE_SCRIPT'
const OUT_OF_SCRIPT = '（剧本没有下一句）'

export class FakeAdapter implements PlatformAdapter {
  readonly id: PlatformId
  readonly name = 'Fake'
  /** Every message the app sent, per account, for the run to check. */
  readonly sent: { accountId: string; text: string; files?: string[] }[] = []
  private readonly accounts = new Map<string, FakeAccount>()
  private readonly queues = new Map<string, FakeStep[]>()
  private readonly statuses = new Map<string, ConnectionStatus>()
  private readonly listeners = new Set<AdapterListener>()

  constructor(script: FakeScript) {
    this.id = script.platform ?? 'meta-muse'
    for (const account of script.accounts) {
      this.accounts.set(account.id, account)
      this.queues.set(account.id, [...account.steps])
      this.statuses.set(account.id, 'online')
    }
  }

  async listAccounts(): Promise<PlatformAccount[]> {
    return [...this.accounts.values()].map((a) => ({ id: a.id, platformId: this.id, displayName: a.displayName, handle: a.id }))
  }

  async connect(accountId: string): Promise<ConnectionStatus> {
    this.setStatus(accountId, 'online')
    return 'online'
  }

  async disconnect(accountId: string): Promise<void> {
    this.setStatus(accountId, 'offline')
  }

  getStatus(accountId: string): ConnectionStatus {
    return this.statuses.get(accountId) ?? 'offline'
  }

  subscribe(listener: AdapterListener): Unsubscribe {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  onMessage(listener: (message: IncomingMessage) => void): Unsubscribe {
    return this.subscribe((event) => { if (event.type === 'message') listener(event.message) })
  }

  async sendMessage(message: OutgoingMessage): Promise<SendReceipt> {
    const { accountId, conversationId, signal } = message
    if (!this.accounts.has(accountId)) throw new AdapterError('unknown-account', `No fake account ${accountId}`)
    this.sent.push({ accountId, text: message.text, ...(message.attachments?.length ? { files: message.attachments.map((a) => a.name) } : {}) })
    const step: FakeStep = this.queues.get(accountId)?.shift() ?? { text: OUT_OF_SCRIPT }
    if (step.kind === 'error') {
      await wait(step.delayMs ?? 0, signal)
      throw new AdapterError('network', step.text)
    }
    if (step.kind === 'lost') {
      await wait(step.delayMs ?? 500, signal)
      const late = step.text
      if (late) setTimeout(() => this.emit({
        type: 'message',
        message: { id: createId('fake_in'), conversationId, accountId, text: late, createdAt: Date.now() }
      }), step.lateMs ?? 1_000)
      throw new AdapterError('timeout', '等待确认超时')
    }
    const receipt: SendReceipt = { messageId: createId('fake_out'), acceptedAt: Date.now() }
    message.onAccepted?.()
    this.emit({ type: 'typing', conversationId, accountId, isTyping: true })
    try {
      if (step.kind === 'silent') {
        await wait(step.delayMs ?? message.replyTimeoutMs ?? 60_000, signal)
        throw new AdapterError('no-reply', 'No reply')
      }
      if (step.kind === 'late') {
        await wait(step.delayMs ?? 300, signal)
        setTimeout(() => this.emit({
          type: 'message',
          message: { id: createId('fake_in'), conversationId, accountId, text: step.text, createdAt: Date.now(), replyTo: receipt.messageId }
        }), step.lateMs ?? 1_000)
        throw new AdapterError('no-reply', 'No reply')
      }
      await wait(step.delayMs ?? 300, signal)
      if (step.kind === 'abort') throw new AdapterError('network', step.text ?? 'Aborted')
      const media = !step.kind || step.kind === 'reply' ? step.media : undefined
      this.emit({
        type: 'message',
        message: { id: createId('fake_in'), conversationId, accountId, text: step.text, createdAt: Date.now(), replyTo: receipt.messageId, ...(media?.length ? { media } : {}) }
      })
      return receipt
    } finally {
      this.emit({ type: 'typing', conversationId, accountId, isTyping: false })
    }
  }

  private setStatus(accountId: string, status: ConnectionStatus): void {
    if (this.statuses.get(accountId) === status) return
    this.statuses.set(accountId, status)
    this.emit({ type: 'status', accountId, status })
  }

  private emit(event: AdapterEvent): void {
    for (const listener of this.listeners) listener(event)
  }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new Error('Aborted'))
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason ?? new Error('Aborted')) }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** The script saved for this run, or undefined in a normal app. */
export function readFakeScript(storage: Pick<Storage, 'getItem'> | undefined, search: string): FakeScript | undefined {
  try {
    const e2e = new URLSearchParams(search).get('e2e') === '1' || storage?.getItem('BOTHUB_E2E') === '1'
    const raw = e2e ? storage?.getItem(FAKE_SCRIPT_KEY) : null
    if (!raw) return undefined
    const script = JSON.parse(raw) as FakeScript
    return Array.isArray(script.accounts) ? script : undefined
  } catch {
    return undefined
  }
}
