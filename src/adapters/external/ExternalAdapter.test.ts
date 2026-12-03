import { describe, expect, it } from 'vitest'
import type { ExternalBridge, ExternalEvent } from '@shared/externalAgents'
import { AdapterError, type AdapterEvent } from '../types'
import { ExternalAdapter, decodeExternalError } from './ExternalAdapter'
import { setExternalConfirmHandler } from './confirmGate'

function fakeBridge(chat: ExternalBridge['chat']) {
  const listeners = new Set<(e: ExternalEvent) => void>()
  const cancelled: string[] = []
  const bridge: ExternalBridge = {
    listAccounts: async () => ['x1'],
    config: async () => ({ kind: 'cli', name: 'Claude CLI', command: 'claude', args: ['-p', '{prompt}'], input: 'arg', cwd: '', timeoutMs: 1000, needsConfirm: true }),
    configure: async () => { throw new Error('unused') },
    confirmCommand: async () => { throw new Error('unused') },
    remove: async () => undefined,
    chat,
    cancel: async (_a, id) => { cancelled.push(id) },
    onEvent: (l) => { listeners.add(l); return () => listeners.delete(l) }
  }
  return { bridge, emit: (e: ExternalEvent) => listeners.forEach((l) => l(e)), cancelled }
}

describe('ExternalAdapter', () => {
  it('decodes IPC error codes', () => {
    expect(decodeExternalError(new Error("Error invoking remote method 'x': Error: [external:timeout] 超时"))).toEqual({ code: 'timeout', message: '超时' })
    expect(decodeExternalError('plain')).toEqual({ code: 'unknown', message: 'plain' })
  })

  it('relays progress as deltas, then the final message with the session id', async () => {
    const fake = fakeBridge(async (req) => {
      fake.emit({ type: 'accepted', requestId: req.requestId, accountId: req.accountId, sessionId: 's1' })
      fake.emit({ type: 'progress', requestId: req.requestId, accountId: req.accountId, sessionId: 's1', text: 'par' })
      expect(req.workspaceScope).toBe('room-1')
      return { messageId: 'm1', sessionId: 's1', text: 'partial done', createdAt: 1 }
    })
    const adapter = new ExternalAdapter(() => fake.bridge)
    const seen: AdapterEvent[] = []
    adapter.subscribe((e) => seen.push(e))
    let acceptedWith: string | undefined
    const receipt = await adapter.sendMessage({
      conversationId: 'c', accountId: 'x1', text: 'hi', workspaceScope: 'room-1', onAccepted: (sid) => { acceptedWith = sid }
    })
    expect(receipt.sessionId).toBe('s1')
    expect(acceptedWith).toBe('s1')
    expect(seen.some((e) => e.type === 'message_delta' && e.text === 'par')).toBe(true)
    expect(seen.some((e) => e.type === 'message' && e.message.text === 'partial done')).toBe(true)
    expect(adapter.getStatus('x1')).toBe('online')
  })

  it('a missing confirmation fails before acceptance and flags the account', async () => {
    const fake = fakeBridge(async () => { throw new Error('[external:needs-confirm] 首次运行此命令前需要你在界面确认') })
    const adapter = new ExternalAdapter(() => fake.bridge)
    const err = await adapter.sendMessage({ conversationId: 'c', accountId: 'x1', text: 'hi' }).catch((e) => e)
    expect(err).toBeInstanceOf(AdapterError)
    expect(err.code).toBe('not-connected')
    expect(adapter.getStatus('x1')).toBe('attention')
    expect(await adapter.connect('x1')).toBe('attention')
  })

  it('a failure after acceptance is no-reply; abort cancels the main-side run', async () => {
    const controller = new AbortController()
    const fake = fakeBridge((req) => new Promise((_resolve, reject) => {
      fake.emit({ type: 'accepted', requestId: req.requestId, accountId: req.accountId })
      setTimeout(() => reject(new Error('[external:timeout] 外部成员超时')), 20)
    }))
    const adapter = new ExternalAdapter(() => fake.bridge)
    const err = await adapter.sendMessage({ conversationId: 'c', accountId: 'x1', text: 'hi' }).catch((e) => e)
    expect(err.code).toBe('no-reply')
    expect(adapter.getStatus('x1')).toBe('online')

    const hang = fakeBridge(() => new Promise(() => undefined))
    const a2 = new ExternalAdapter(() => hang.bridge)
    const run = a2.sendMessage({ conversationId: 'c', accountId: 'x1', text: 'hi', signal: controller.signal })
    void run.catch(() => undefined)
    // The first-run check reads the config first; abort once the run is under way.
    await new Promise((r) => setTimeout(r, 0))
    controller.abort()
    await new Promise((r) => setTimeout(r, 0))
    expect(hang.cancelled).toHaveLength(1)
    void run.catch(() => undefined)
  })

  it('asks the UI before a first run: refused skips the turn, allowed runs it', async () => {
    let chats = 0
    const fake = fakeBridge(async () => { chats++; return { messageId: 'm', text: 'ok', createdAt: 1 } })
    const adapter = new ExternalAdapter(() => fake.bridge)
    let answer = false
    const asked: string[] = []
    const off = setExternalConfirmHandler(async (req) => { asked.push(req.config.command); return answer })
    try {
      const err = await adapter.sendMessage({ conversationId: 'c', accountId: 'x1', text: 'hi' }).catch((e) => e)
      expect(err).toBeInstanceOf(AdapterError)
      expect(err.code).toBe('not-connected')
      expect(chats).toBe(0)
      expect(adapter.getStatus('x1')).toBe('attention')
      answer = true
      await adapter.sendMessage({ conversationId: 'c', accountId: 'x1', text: 'hi' })
      expect(chats).toBe(1)
      expect(asked).toEqual(['claude', 'claude'])
    } finally {
      off()
    }
  })
})
