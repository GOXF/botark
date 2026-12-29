import { net } from 'electron'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {
  FO_ASK_TIMEOUT_MS,
  FO_ERROR_KEY_INVALID,
  FO_ERROR_KEY_REJECTED,
  FO_ERROR_NOT_CONFIGURED,
  FO_ERROR_RATE_LIMITED,
  FO_ERROR_TOOL,
  FO_ERROR_UNAVAILABLE,
  type FoAskResult,
  type FoAuthStatus,
  type FoTurnStatus
} from '@shared/fo'
import { createMutex } from '@shared/proxyPool'
import { deleteVaultSecret, getVaultSecret, listVaultKeys, setVaultSecret } from '../securityVault'
import { loadAccountProxyUrl } from '../muse/accountProxy'
import { proxyFetch } from '../proxyTransport'

/**
 * Fo by Wajo client.
 *
 * Fo exposes an official MCP server (streamable HTTP) at
 * https://mcp.api.wajo.ai/fo. Authentication is a per-user Wajo API key
 * (`wak_…`, OG Fo plan or higher) sent as the `X-API-Key` header. The key is
 * stored per BotArk account in the encrypted vault and never leaves Main.
 *
 * Tools used: `ask_fo`, `get_fo_reply`, and `list_fo_conversations` (key
 * verification only). `ask_fo` waits server-side up to ~45s; a turn that is
 * still `working` must be followed with `get_fo_reply`, never re-asked.
 */

export const FO_MCP_URL = 'https://mcp.api.wajo.ai/fo'
const VAULT_PREFIX = 'internal.fo.'
const REPLY_TIMEOUT_MS = 60_000
const READ_TIMEOUT_MS = 30_000

interface StoredFoAccount {
  accountId: string
  apiKey: string
  displayName: string
  conversationId?: string
  updatedAt: number
}

/** Serializes vault read-modify-write cycles so in-flight turns cannot clobber rekeys or clears. */
const withAccountLock = createMutex()

function vaultKey(accountId: string): string {
  if (typeof accountId !== 'string' || !/^[\w-]{1,100}$/.test(accountId)) {
    throw new Error('Invalid Fo account ID')
  }
  return VAULT_PREFIX + accountId
}

async function readAccount(accountId: string): Promise<StoredFoAccount | null> {
  const value = await getVaultSecret(vaultKey(accountId))
  if (!value) return null
  try {
    const parsed = JSON.parse(value) as Partial<StoredFoAccount> | null
    if (!parsed || typeof parsed.apiKey !== 'string' || !parsed.apiKey) return null
    return {
      accountId,
      apiKey: parsed.apiKey,
      displayName: typeof parsed.displayName === 'string' && parsed.displayName ? parsed.displayName : 'Fo',
      ...(typeof parsed.conversationId === 'string' && parsed.conversationId
        ? { conversationId: parsed.conversationId }
        : {}),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0
    }
  } catch {
    return null
  }
}

async function writeAccount(account: StoredFoAccount): Promise<void> {
  await setVaultSecret(vaultKey(account.accountId), JSON.stringify(account))
}

/** A Wajo API key is `wak_…`; reject anything else before it reaches the wire. */
export function validateFoApiKey(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const key = value.trim()
  if (!/^wak_[!-~]+$/.test(key)) return null
  return key
}

type ToolCaller = (
  accountId: string,
  apiKey: string,
  tool: string,
  args: Record<string, unknown>,
  timeoutMs: number
) => Promise<unknown>

let toolCallerOverride: ToolCaller | null = null

/** Test seam: replace the MCP transport with a mock. Pass null to restore. */
export function __setFoToolCallerForTests(caller: ToolCaller | null): void {
  toolCallerOverride = caller
}

function requireToolSuccess(result: unknown): unknown {
  if (asRecord(result).isError === true) {
    // Avoid leaking provider response text into the UI or logs on failure.
    throw new Error(FO_ERROR_TOOL)
  }
  return result
}

async function callFoTool(
  accountId: string,
  apiKey: string,
  tool: string,
  args: Record<string, unknown>,
  timeoutMs: number
): Promise<unknown> {
  if (toolCallerOverride) return requireToolSuccess(await toolCallerOverride(accountId, apiKey, tool, args, timeoutMs))
  // Fail closed on unreadable proxy config, same as the Today client.
  const proxyUrl = await loadAccountProxyUrl(accountId)
  const customFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    if (proxyUrl) return proxyFetch(proxyUrl, target, init)
    return net.fetch(target, init)
  }) as typeof fetch
  const transport = new StreamableHTTPClientTransport(new URL(FO_MCP_URL), {
    requestInit: { headers: { 'X-API-Key': apiKey } },
    fetch: customFetch
  })
  const client = new Client({ name: 'BotArk', version: '1' })
  try {
    await client.connect(transport, { timeout: READ_TIMEOUT_MS })
    return requireToolSuccess(await client.callTool({ name: tool, arguments: args }, undefined, { timeout: timeoutMs }))
  } finally {
    try {
      await client.close()
    } catch {
      /* closing must not mask the tool result */
    }
  }
}

/** MCP tool results arrive as structuredContent and/or text content (JSON or plain). */
export function extractToolPayload(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result
  const record = result as Record<string, unknown>
  if (record.structuredContent && typeof record.structuredContent === 'object') {
    return record.structuredContent
  }
  const content = Array.isArray(record.content) ? record.content : []
  const texts = content
    .filter((part): part is { type: string; text: string } =>
      Boolean(part) && typeof part === 'object' && (part as { type?: unknown }).type === 'text' &&
      typeof (part as { text?: unknown }).text === 'string')
    .map((part) => part.text)
  if (texts.length === 0) return record
  const joined = texts.join('\n').trim()
  try {
    return JSON.parse(joined) as unknown
  } catch {
    return { response: joined }
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return undefined
}

const COMPLETE_STATUSES = new Set(['complete', 'completed', 'done', 'succeeded', 'success', 'finished'])
const FAILED_STATUSES = new Set([
  'failed',
  'error',
  'errored',
  'cancelled',
  'canceled',
  'rejected',
  'expired',
  'timeout',
  'timed_out'
])

function hasExplicitError(record: Record<string, unknown>): boolean {
  if (record.ok === false || record.success === false) return true
  const error = record.error
  if (typeof error === 'string') return error.trim().length > 0
  if (error && typeof error === 'object') return Object.keys(error).length > 0
  return false
}

/**
 * Normalize a Fo turn payload. Fails closed: explicit error payloads are
 * failures, unknown non-terminal statuses keep polling (bounded by the
 * adapter's overall deadline) instead of emitting progress as a final reply,
 * and a status-less payload only completes when it actually carries a reply.
 */
export function parseFoTurn(payload: unknown): { status: FoTurnStatus; conversationId?: string; reply?: string } {
  const record = asRecord(payload)
  const rawStatus = pickString(record, ['status', 'state'])?.trim().toLowerCase()
  const reply = pickString(record, ['response', 'reply', 'text', 'message', 'progress'])
  const conversationId = pickString(record, ['conversationId', 'conversation_id'])
  let status: FoTurnStatus
  if (hasExplicitError(record) || (rawStatus !== undefined && FAILED_STATUSES.has(rawStatus))) {
    status = 'failed'
  } else if (rawStatus !== undefined && COMPLETE_STATUSES.has(rawStatus)) {
    status = 'complete'
  } else if (rawStatus !== undefined) {
    // Known working states (`working`, `in_progress`, `pending`, `running`,
    // `queued`, `processing`, `waiting_approval`, …) and any unrecognized
    // non-terminal state keep polling until the adapter's overall deadline.
    status = 'working'
  } else {
    status = reply ? 'complete' : 'failed'
  }
  return {
    status,
    ...(conversationId ? { conversationId } : {}),
    ...(reply ? { reply } : {})
  }
}

/**
 * HTTP status for a failed MCP call. `StreamableHTTPError` carries the HTTP
 * status on `error.code` (its message often omits it); JSON-RPC `McpError`
 * codes are negative and ignored here.
 */
export function errorStatus(error: unknown): number {
  if (error && typeof error === 'object' && 'code' in error) {
    const raw = (error as { code?: unknown }).code
    const code = typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d{3}$/.test(raw.trim())
        ? Number(raw.trim())
        : Number.NaN
    if (Number.isInteger(code) && code >= 100 && code <= 599) return code
  }
  const message = error instanceof Error ? error.message : String(error)
  if (/\b(401|403)\b/.test(message) || /\b(unauthorized|forbidden)\b/i.test(message)) {
    return /\b403\b/.test(message) || /\bforbidden\b/i.test(message) ? 403 : 401
  }
  const httpMatch = /\bHTTP\s+(\d{3})\b/i.exec(message) ?? /\bstatus(?:\s+code)?\s+(\d{3})\b/i.exec(message)
  if (httpMatch) return Number(httpMatch[1])
  if (/\b429\b/.test(message) || /too many requests|rate.?limit/i.test(message)) return 429
  return 0
}

function failure(error: unknown): { ok: false; status: number; message: string } {
  const status = errorStatus(error)
  return {
    ok: false,
    status,
    message:
      status === 401 || status === 403
        ? FO_ERROR_KEY_REJECTED
        : status === 429
          ? FO_ERROR_RATE_LIMITED
          : status >= 500
            ? FO_ERROR_UNAVAILABLE
            : error instanceof Error
              ? error.message
              : String(error)
  }
}

export async function foAuthStatus(accountId: string): Promise<FoAuthStatus> {
  const account = await readAccount(accountId)
  if (!account) return { accountId, signedIn: false }
  return {
    accountId,
    signedIn: true,
    displayName: account.displayName,
    handle: 'Fo · Wajo',
    conversationId: account.conversationId
  }
}

export async function foListAccounts(): Promise<FoAuthStatus[]> {
  const ids = listVaultKeys(VAULT_PREFIX).map((key) => key.slice(VAULT_PREFIX.length))
  const statuses: FoAuthStatus[] = []
  for (const id of ids) statuses.push(await foAuthStatus(id))
  return statuses.filter((status) => status.signedIn)
}

/**
 * Verify the key against Fo first; only a working key is stored. Replacing the
 * key with a different one resets the remembered conversation, since it belongs
 * to the previous Wajo account.
 */
export async function foConfigure(
  accountId: string,
  apiKeyInput: string,
  displayName?: string
): Promise<FoAuthStatus> {
  const apiKey = validateFoApiKey(apiKeyInput)
  if (!apiKey) {
    return { accountId, signedIn: false, detail: FO_ERROR_KEY_INVALID }
  }
  try {
    await callFoTool(accountId, apiKey, 'list_fo_conversations', {}, READ_TIMEOUT_MS)
  } catch (error) {
    return { accountId, signedIn: false, detail: failure(error).message }
  }
  await withAccountLock(async () => {
    const prev = await readAccount(accountId)
    const sameKey = prev?.apiKey === apiKey
    await writeAccount({
      accountId,
      apiKey,
      displayName: displayName?.trim() || prev?.displayName || 'Fo',
      ...(sameKey && prev?.conversationId ? { conversationId: prev.conversationId } : {}),
      updatedAt: Date.now()
    })
  })
  return foAuthStatus(accountId)
}

export async function foClearAuth(accountId: string): Promise<FoAuthStatus> {
  if (accountId === '*') {
    await withAccountLock(async () => {
      for (const key of listVaultKeys(VAULT_PREFIX)) await deleteVaultSecret(key)
    })
    return { accountId, signedIn: false }
  }
  const key = vaultKey(accountId)
  await withAccountLock(() => deleteVaultSecret(key))
  return { accountId, signedIn: false }
}

/** Forget the remembered conversation so the next message starts a fresh Fo thread. */
export async function foForgetConversation(accountId: string): Promise<FoAuthStatus> {
  const key = vaultKey(accountId)
  await withAccountLock(async () => {
    const current = await readAccount(accountId)
    if (!current?.conversationId) return
    const { conversationId: _dropped, ...rest } = current
    await setVaultSecret(key, JSON.stringify({ ...rest, updatedAt: Date.now() }))
  })
  return foAuthStatus(accountId)
}

/**
 * Persist the conversation id for a completed step without ever writing back
 * the caller's stale snapshot: re-read under the lock and only update when the
 * account still exists with the exact key that authorized this call.
 */
async function rememberConversation(accountId: string, apiKeyUsed: string, conversationId?: string): Promise<void> {
  if (!conversationId) return
  await withAccountLock(async () => {
    const current = await readAccount(accountId)
    if (!current || current.apiKey !== apiKeyUsed) return
    if (current.conversationId === conversationId) return
    await writeAccount({ ...current, conversationId, updatedAt: Date.now() })
  })
}

export async function foAsk(
  accountId: string,
  text: string,
  opts: { conversationId?: string; newConversation?: boolean } = {}
): Promise<FoAskResult> {
  const account = await readAccount(accountId)
  if (!account) return { ok: false, status: 401, message: FO_ERROR_NOT_CONFIGURED }
  const args: Record<string, unknown> = { message: text }
  if (opts.newConversation) args.newConversation = true
  else if (opts.conversationId ?? account.conversationId) {
    args.conversationId = opts.conversationId ?? account.conversationId
  }
  try {
    const payload = extractToolPayload(
      await callFoTool(accountId, account.apiKey, 'ask_fo', args, FO_ASK_TIMEOUT_MS)
    )
    const turn = parseFoTurn(payload)
    if (turn.status !== 'failed') await rememberConversation(accountId, account.apiKey, turn.conversationId)
    return { ok: true, ...turn }
  } catch (error) {
    return failure(error)
  }
}

export async function foReply(
  accountId: string,
  opts: { conversationId?: string; waitSeconds?: number } = {}
): Promise<FoAskResult> {
  const account = await readAccount(accountId)
  if (!account) return { ok: false, status: 401, message: FO_ERROR_NOT_CONFIGURED }
  const args: Record<string, unknown> = {}
  const conversationId = opts.conversationId ?? account.conversationId
  if (conversationId) args.conversationId = conversationId
  if (opts.waitSeconds !== undefined) {
    args.waitSeconds = Math.max(0, Math.min(40, Math.floor(opts.waitSeconds)))
  }
  try {
    const payload = extractToolPayload(
      await callFoTool(accountId, account.apiKey, 'get_fo_reply', args, REPLY_TIMEOUT_MS)
    )
    const turn = parseFoTurn(payload)
    if (turn.status !== 'failed') await rememberConversation(accountId, account.apiKey, turn.conversationId)
    return { ok: true, ...turn }
  } catch (error) {
    return failure(error)
  }
}
