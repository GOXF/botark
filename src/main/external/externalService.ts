import { randomUUID } from 'node:crypto'
import type {
  ExternalChatRequest, ExternalChatResult, ExternalDraft, ExternalEvent, ExternalPublicConfig
} from '@shared/externalAgents'
import { createMutex } from '@shared/proxyPool'
import { buildInvocation, runCli, type SpawnLike } from './cliRunner'
import { confirmCli, needsConfirm, publicConfig, resolveDraft, validAccountId, type StoredExternal } from './externalConfig'
import { ExternalRunError, redactSecrets } from './externalErrors'
import { buildMessages, type ExternalHistory } from './externalHistory'
import { runOpenAiTurn, type FetchLike } from './openaiClient'

export const VAULT_PREFIX = 'internal.external.'

export interface ExternalVault {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<unknown>
  delete(key: string): Promise<void>
  list(prefix: string): string[]
}

export interface ExternalServiceDeps {
  vault: ExternalVault
  history: ExternalHistory
  /** fetch for this account (account proxy applied). */
  fetchFor(accountId: string): Promise<FetchLike>
  /** Room workspace directory for a scope (workspace portal / MCP hub binding). */
  workspaceDir(scope: string | undefined): Promise<string | undefined>
  emit(event: ExternalEvent): void
  spawn?: SpawnLike
}

/**
 * Main-process side of 外部成员: configs in the vault, one AbortController per
 * running turn, and the two runners. Every error that leaves here is an
 * ExternalRunError with the API key redacted.
 */
export function createExternalService(deps: ExternalServiceDeps) {
  const lock = createMutex()
  const runs = new Map<string, { accountId: string; controller: AbortController }>()
  const key = (accountId: string) => VAULT_PREFIX + validAccountId(accountId)

  async function load(accountId: string): Promise<StoredExternal | null> {
    const raw = await deps.vault.get(key(accountId))
    if (!raw) {
      if (deps.vault.list(key(accountId)).includes(key(accountId))) throw new ExternalRunError('config', '无法解密外部成员配置')
      return null
    }
    return JSON.parse(raw) as StoredExternal
  }
  async function save(accountId: string, stored: StoredExternal): Promise<ExternalPublicConfig> {
    await deps.vault.set(key(accountId), JSON.stringify(stored))
    return publicConfig(stored)
  }

  async function chatOpenAi(stored: Extract<StoredExternal, { kind: 'openai' }>, req: ExternalChatRequest, signal: AbortSignal) {
    const thread = deps.history.open(req.accountId, req.sessionId)
    deps.emit({ type: 'accepted', requestId: req.requestId, accountId: req.accountId, sessionId: thread.sessionId })
    const text = await runOpenAiTurn({
      config: stored,
      apiKey: stored.apiKey ?? '',
      messages: buildMessages(stored.systemPrompt, thread.messages, req.text),
      fetch: await deps.fetchFor(req.accountId),
      signal,
      onDelta: (sofar) => deps.emit({
        type: 'progress', requestId: req.requestId, accountId: req.accountId, sessionId: thread.sessionId, text: sofar
      })
    })
    deps.history.append(req.accountId, thread.sessionId, [
      { role: 'user', content: req.text },
      { role: 'assistant', content: text }
    ])
    return { text, sessionId: thread.sessionId }
  }

  async function chatCli(stored: Extract<StoredExternal, { kind: 'cli' }>, req: ExternalChatRequest, signal: AbortSignal) {
    if (needsConfirm(stored)) throw new ExternalRunError('needs-confirm', '首次运行此命令前需要你在界面确认')
    const invocation = buildInvocation(stored, req.text)
    const cwd = stored.cwd || (await deps.workspaceDir(req.workspaceScope)) || undefined
    deps.emit({ type: 'accepted', requestId: req.requestId, accountId: req.accountId })
    const text = await runCli(invocation, {
      cwd, timeoutMs: stored.timeoutMs, signal, spawn: deps.spawn,
      onOutput: (sofar) => deps.emit({ type: 'progress', requestId: req.requestId, accountId: req.accountId, text: sofar })
    })
    // Stateless: no sessionId, so the room resends recent context every turn.
    return { text, sessionId: undefined }
  }

  return {
    listAccounts: () => deps.vault.list(VAULT_PREFIX).map((k) => k.slice(VAULT_PREFIX.length)),
    config: async (accountId: string) => {
      const stored = await load(accountId)
      return stored && publicConfig(stored)
    },
    configure: (accountId: string, draft: ExternalDraft) =>
      lock(async () => save(accountId, resolveDraft(await load(accountId), draft))),
    confirmCommand: (accountId: string, fingerprint: string) =>
      lock(async () => {
        const stored = await load(accountId)
        if (!stored) throw new ExternalRunError('config', '外部成员不存在')
        return save(accountId, confirmCli(stored, fingerprint))
      }),
    remove: (accountId: string) =>
      lock(async () => {
        for (const run of runs.values()) if (run.accountId === accountId) run.controller.abort()
        await deps.vault.delete(key(accountId))
        deps.history.dropAccount(accountId)
      }),
    cancel: async (accountId: string, requestId: string) => {
      const run = runs.get(requestId)
      if (run && run.accountId === accountId) run.controller.abort()
    },
    cancelAll: () => {
      for (const run of runs.values()) run.controller.abort()
    },
    async chat(req: ExternalChatRequest): Promise<ExternalChatResult> {
      validAccountId(req.accountId)
      if (typeof req.requestId !== 'string' || !req.requestId || runs.has(req.requestId)) {
        throw new ExternalRunError('config', '无效的请求 ID')
      }
      if (typeof req.text !== 'string') throw new ExternalRunError('config', '消息格式不对')
      const controller = new AbortController()
      runs.set(req.requestId, { accountId: req.accountId, controller })
      let stored: StoredExternal | null = null
      try {
        stored = await load(req.accountId)
        if (!stored) throw new ExternalRunError('config', '外部成员未配置')
        const { text, sessionId } = stored.kind === 'openai'
          ? await chatOpenAi(stored, req, controller.signal)
          : await chatCli(stored, req, controller.signal)
        return { messageId: randomUUID(), sessionId, text, createdAt: Date.now() }
      } catch (error) {
        const secret = stored?.kind === 'openai' ? stored.apiKey : undefined
        if (error instanceof ExternalRunError) throw new ExternalRunError(error.code, redactSecrets(error.message, [secret]))
        throw new ExternalRunError('network', '外部成员运行失败')
      } finally {
        runs.delete(req.requestId)
      }
    }
  }
}

export type ExternalService = ReturnType<typeof createExternalService>
