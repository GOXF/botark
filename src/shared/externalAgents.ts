/**
 * GOXF「外部成员」: an OpenAI-compatible HTTP API or a local CLI command that
 * joins rooms as a bot. Shared between main, preload and renderer.
 *
 * Secrets: the API key only travels renderer → main once (configure) and is
 * stored in the main-process vault (safeStorage). Nothing here ever carries it
 * back: {@link ExternalPublicConfig} reports `hasApiKey` instead.
 */

export type ExternalKind = 'openai' | 'cli'

export interface ExternalOpenAiConfig {
  kind: 'openai'
  name: string
  /** e.g. https://api.openai.com/v1 — `/chat/completions` is appended. */
  baseUrl: string
  model: string
  systemPrompt: string
  temperature?: number
  /** Stream with SSE (`stream: true`); off = one JSON response. */
  stream: boolean
  /** Whole turn limit in ms. */
  timeoutMs: number
}

/** How the prompt reaches the command. */
export type ExternalCliInput = 'arg' | 'stdin'

export interface ExternalCliConfig {
  kind: 'cli'
  name: string
  /** Executable only (no arguments), e.g. `claude` or an absolute path. */
  command: string
  /**
   * Argument template, one array entry per argv slot. `{prompt}` inside an
   * entry is replaced with the turn text; nothing is ever parsed by a shell.
   */
  args: string[]
  input: ExternalCliInput
  /** Working directory; empty = the room's workspace directory. */
  cwd: string
  timeoutMs: number
  /**
   * First-run confirmation: when the user approved this exact command line.
   * Cleared whenever command / args / input / cwd change.
   */
  confirmedAt?: number
  /** Fingerprint of what was confirmed (see `cliFingerprint`). */
  confirmedFingerprint?: string
}

export type ExternalConfig = ExternalOpenAiConfig | ExternalCliConfig

export type ExternalPublicConfig =
  | (ExternalOpenAiConfig & { hasApiKey: boolean })
  | (ExternalCliConfig & { needsConfirm: boolean })

/** What the renderer may send to configure; `apiKey` is write-only. */
export type ExternalDraft =
  | (Partial<Omit<ExternalOpenAiConfig, 'kind'>> & { kind: 'openai'; apiKey?: string })
  | (Partial<Omit<ExternalCliConfig, 'kind' | 'confirmedAt' | 'confirmedFingerprint'>> & { kind: 'cli' })

export interface ExternalChatRequest {
  accountId: string
  requestId: string
  conversationId: string
  /** Main-side history thread (OpenAI). Missing = start a new one. */
  sessionId?: string
  /** Room id: picks the default working directory for CLI members. */
  workspaceScope?: string
  text: string
}

export interface ExternalChatResult {
  messageId: string
  sessionId?: string
  text: string
  createdAt: number
}

export type ExternalEvent =
  | { type: 'accepted'; requestId: string; accountId: string; sessionId?: string }
  | { type: 'progress'; requestId: string; accountId: string; sessionId?: string; text: string }

export type ExternalErrorCode =
  | 'needs-confirm'
  | 'timeout'
  | 'cancelled'
  | 'http'
  | 'network'
  | 'process'
  | 'config'

export interface ExternalBridge {
  listAccounts(): Promise<string[]>
  config(accountId: string): Promise<ExternalPublicConfig | null>
  configure(accountId: string, draft: ExternalDraft): Promise<ExternalPublicConfig>
  /** Record the user's first-run approval of the CLI command line shown in the card. */
  confirmCommand(accountId: string, fingerprint: string): Promise<ExternalPublicConfig>
  remove(accountId: string): Promise<void>
  chat(request: ExternalChatRequest): Promise<ExternalChatResult>
  cancel(accountId: string, requestId: string): Promise<void>
  onEvent(listener: (event: ExternalEvent) => void): () => void
  /** Native folder picker for a CLI member's working directory; undefined = cancelled. */
  pickDirectory?(): Promise<string | undefined>
}

export const EXTERNAL_CHANNELS = {
  listAccounts: 'bothub:external:listAccounts',
  config: 'bothub:external:config',
  configure: 'bothub:external:configure',
  confirmCommand: 'bothub:external:confirmCommand',
  remove: 'bothub:external:remove',
  chat: 'bothub:external:chat',
  cancel: 'bothub:external:cancel',
  pickDirectory: 'bothub:external:pickDirectory',
  event: 'bothub:external:event'
} as const

export const EXTERNAL_DEFAULT_TIMEOUT_MS = 120_000
export const EXTERNAL_MAX_TIMEOUT_MS = 30 * 60_000

/**
 * Stable text of what a CLI member will run, shown in the confirm card and
 * hashed into `confirmedFingerprint`. Pure and identical in main and renderer.
 */
export function cliCommandLine(config: Pick<ExternalCliConfig, 'command' | 'args' | 'input' | 'cwd'>): string {
  return JSON.stringify([config.command, config.args, config.input, config.cwd])
}

/** Small non-crypto hash (FNV-1a 32) so the renderer can compute it too. */
export function cliFingerprint(config: Pick<ExternalCliConfig, 'command' | 'args' | 'input' | 'cwd'>): string {
  let hash = 0x811c9dc5
  for (const ch of cliCommandLine(config)) {
    hash ^= ch.codePointAt(0)!
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}
