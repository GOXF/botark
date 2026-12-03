import {
  EXTERNAL_DEFAULT_TIMEOUT_MS, EXTERNAL_MAX_TIMEOUT_MS, cliFingerprint,
  type ExternalCliConfig, type ExternalConfig, type ExternalDraft, type ExternalOpenAiConfig,
  type ExternalPublicConfig
} from '@shared/externalAgents'
import { ExternalRunError } from './externalErrors'

/** Stored form: config plus the write-only key (vault only). */
export type StoredExternal = ExternalConfig & { apiKey?: string }

export function validAccountId(accountId: unknown): string {
  if (typeof accountId !== 'string' || !/^[\w-]{1,100}$/.test(accountId)) {
    throw new ExternalRunError('config', '无效的外部成员 ID')
  }
  return accountId
}

function timeout(value: number | undefined, fallback: number | undefined): number {
  const ms = value ?? fallback ?? EXTERNAL_DEFAULT_TIMEOUT_MS
  if (!Number.isFinite(ms) || ms < 1000 || ms > EXTERNAL_MAX_TIMEOUT_MS) {
    throw new ExternalRunError('config', '超时需在 1 秒到 30 分钟之间')
  }
  return Math.round(ms)
}

function name(value: string | undefined, fallback: string | undefined, kind: string): string {
  const text = (value ?? fallback ?? '').trim() || (kind === 'cli' ? '本地命令' : '外部 API')
  return text.slice(0, 60)
}

function resolveOpenAi(current: StoredExternal | null, draft: Extract<ExternalDraft, { kind: 'openai' }>) {
  const prev = current?.kind === 'openai' ? current : undefined
  const raw = (draft.baseUrl ?? prev?.baseUrl ?? '').trim()
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new ExternalRunError('config', '请填写有效的 API 地址')
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.search || url.hash) {
    throw new ExternalRunError('config', 'API 地址需要 HTTPS，或本机 HTTP（localhost）')
  }
  const baseUrl = url.href.replace(/\/+$/, '')
  const typed = draft.apiKey?.trim()
  if (typed && /[^!-~]/.test(typed)) throw new ExternalRunError('config', 'API Key 格式不对')
  // A key never follows the config to a different host unless typed again.
  const apiKey = typed || (prev && prev.baseUrl === baseUrl ? prev.apiKey : undefined)
  if (prev?.apiKey && prev.baseUrl !== baseUrl && !typed) {
    throw new ExternalRunError('config', '换了 API 地址，请重新输入 API Key')
  }
  const model = (draft.model ?? prev?.model ?? '').trim()
  if (!model || model.length > 200 || /[\0\r\n]/.test(model)) throw new ExternalRunError('config', '请填写模型名')
  const temperature = draft.temperature ?? prev?.temperature
  if (temperature !== undefined && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
    throw new ExternalRunError('config', 'temperature 需在 0 到 2 之间')
  }
  const config: ExternalOpenAiConfig & { apiKey?: string } = {
    kind: 'openai',
    name: name(draft.name, prev?.name, 'openai'),
    baseUrl, model, temperature,
    systemPrompt: (draft.systemPrompt ?? prev?.systemPrompt ?? '').slice(0, 20_000),
    stream: draft.stream ?? prev?.stream ?? true,
    timeoutMs: timeout(draft.timeoutMs, prev?.timeoutMs),
    ...(apiKey ? { apiKey } : {})
  }
  return config
}

function resolveCli(current: StoredExternal | null, draft: Extract<ExternalDraft, { kind: 'cli' }>) {
  const prev = current?.kind === 'cli' ? current : undefined
  const command = (draft.command ?? prev?.command ?? '').trim()
  if (!command || command.length > 1000 || /[\0\r\n]/.test(command)) throw new ExternalRunError('config', '请填写命令')
  const args = draft.args ?? prev?.args ?? []
  if (!Array.isArray(args) || args.length > 64 || args.some((a) => typeof a !== 'string' || a.length > 4000 || a.includes('\0'))) {
    throw new ExternalRunError('config', '参数模板格式不对')
  }
  const input = draft.input ?? prev?.input ?? 'arg'
  if (input !== 'arg' && input !== 'stdin') throw new ExternalRunError('config', '输入方式只能是参数或 stdin')
  const cwd = (draft.cwd ?? prev?.cwd ?? '').trim()
  if (/[\0\r\n]/.test(cwd)) throw new ExternalRunError('config', '工作目录格式不对')
  const next: ExternalCliConfig = {
    kind: 'cli',
    name: name(draft.name, prev?.name, 'cli'),
    command, args: [...args], input, cwd,
    timeoutMs: timeout(draft.timeoutMs, prev?.timeoutMs)
  }
  // Keep the approval only while the confirmed command line is unchanged.
  if (prev?.confirmedAt && prev.confirmedFingerprint === cliFingerprint(next)) {
    next.confirmedAt = prev.confirmedAt
    next.confirmedFingerprint = prev.confirmedFingerprint
  }
  return next
}

export function resolveDraft(current: StoredExternal | null, draft: ExternalDraft): StoredExternal {
  if (!draft || (draft.kind !== 'openai' && draft.kind !== 'cli')) throw new ExternalRunError('config', '未知的外部成员类型')
  if (current && current.kind !== draft.kind) throw new ExternalRunError('config', '不能改变外部成员类型，请新建一个')
  return draft.kind === 'openai' ? resolveOpenAi(current, draft) : resolveCli(current, draft)
}

export function needsConfirm(config: ExternalCliConfig): boolean {
  return !config.confirmedAt || config.confirmedFingerprint !== cliFingerprint(config)
}

/** Record approval of exactly the command line the card showed. */
export function confirmCli(config: StoredExternal, fingerprint: string, now = Date.now()): ExternalCliConfig {
  if (config.kind !== 'cli') throw new ExternalRunError('config', '只有本地命令需要确认')
  if (fingerprint !== cliFingerprint(config)) throw new ExternalRunError('config', '命令已改动，请重新确认')
  return { ...config, confirmedAt: now, confirmedFingerprint: fingerprint }
}

/** Renderer-safe view: the API key is reduced to a flag. */
export function publicConfig(stored: StoredExternal): ExternalPublicConfig {
  if (stored.kind === 'openai') {
    const { apiKey, ...config } = stored
    return { ...config, hasApiKey: Boolean(apiKey) }
  }
  return { ...stored, needsConfirm: needsConfirm(stored) }
}
