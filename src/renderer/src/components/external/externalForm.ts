import {
  EXTERNAL_MAX_TIMEOUT_MS,
  type ExternalCliConfig, type ExternalCliInput, type ExternalDraft, type ExternalPublicConfig
} from '@shared/externalAgents'

/**
 * GOXF 外部成员: pure helpers behind the add-bot forms (v33 mock) and the
 * first-run confirmation. No React, no IPC: the forms call these, then hand
 * the draft to main, which re-validates everything (main is the authority).
 */

export interface ApiFormValues {
  name: string
  baseUrl: string
  model: string
  /** Write-only; empty while editing = keep the saved key. */
  apiKey: string
  systemPrompt: string
  stream: boolean
  timeoutSec: string
}

export interface CliFormValues {
  name: string
  command: string
  args: string[]
  input: ExternalCliInput
  cwd: string
  timeoutSec: string
}

export type DraftResult<T extends ExternalDraft['kind']> =
  | { ok: true; draft: Extract<ExternalDraft, { kind: T }> }
  | { ok: false; error: string }

export const API_DEFAULTS: ApiFormValues = {
  name: '', baseUrl: '', model: '', apiKey: '', systemPrompt: '', stream: true, timeoutSec: '120'
}

export const CLI_DEFAULTS: CliFormValues = {
  name: '', command: '', args: ['-p', '{prompt}'], input: 'arg', cwd: '', timeoutSec: '300'
}

export const WINDOWS_SCRIPT_ERROR =
  'Windows 的 .cmd/.bat 会经 cmd 解析，不安全：请填 node.exe 等可执行文件，脚本路径放进参数'

/** Seconds typed in the form (「120」「120 秒」) → ms, within main's limits. */
export function parseTimeoutSec(raw: string): number | undefined {
  const match = /^\s*(\d{1,5})\s*(秒|s)?\s*$/i.exec(raw)
  if (!match) return undefined
  const ms = Number(match[1]) * 1000
  return ms >= 1000 && ms <= EXTERNAL_MAX_TIMEOUT_MS ? ms : undefined
}

const TIMEOUT_ERROR = '超时请填 1 到 1800 之间的秒数'

/** True for https, or plain http only on this machine (mirrors main). */
export function isAllowedBaseUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim())
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return (url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) &&
      !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}

/** Windows runs .cmd/.bat through cmd.exe, which re-parses argv: refused (user chose this, 2026-12-03). */
export function isWindowsScript(command: string, platform: string | undefined): boolean {
  return platform === 'win32' && /\.(cmd|bat)["']?\s*$/i.test(command.trim())
}

export function apiDraft(values: ApiFormValues): DraftResult<'openai'> {
  const baseUrl = values.baseUrl.trim()
  const model = values.model.trim()
  const apiKey = values.apiKey.trim()
  if (!baseUrl) return { ok: false, error: '请填写 API 地址' }
  if (!isAllowedBaseUrl(baseUrl)) return { ok: false, error: 'API 地址需要 HTTPS，或本机 HTTP（localhost）' }
  if (!model) return { ok: false, error: '请填写模型名' }
  if (apiKey && /[^!-~]/.test(apiKey)) return { ok: false, error: 'API Key 格式不对' }
  const timeoutMs = parseTimeoutSec(values.timeoutSec)
  if (!timeoutMs) return { ok: false, error: TIMEOUT_ERROR }
  return {
    ok: true,
    draft: {
      kind: 'openai',
      name: values.name.trim() || model,
      baseUrl, model,
      systemPrompt: values.systemPrompt,
      stream: values.stream,
      timeoutMs,
      ...(apiKey ? { apiKey } : {})
    }
  }
}

export function cliDraft(values: CliFormValues, platform: string | undefined): DraftResult<'cli'> {
  const command = values.command.trim()
  if (!command) return { ok: false, error: '请填写命令' }
  if (/\s/.test(command) && !/[\\/]/.test(command)) {
    return { ok: false, error: '命令只填程序名或完整路径，参数请逐个加到下面' }
  }
  if (isWindowsScript(command, platform)) return { ok: false, error: WINDOWS_SCRIPT_ERROR }
  if (values.input === 'arg' && !values.args.some((a) => a.includes('{prompt}'))) {
    return { ok: false, error: '参数里需要有 {prompt}，或把「消息怎么传」改成 stdin' }
  }
  const timeoutMs = parseTimeoutSec(values.timeoutSec)
  if (!timeoutMs) return { ok: false, error: TIMEOUT_ERROR }
  return {
    ok: true,
    draft: {
      kind: 'cli',
      name: values.name.trim() || command.split(/[\\/]/).pop() || command,
      command,
      args: [...values.args],
      input: values.input,
      cwd: values.cwd.trim(),
      timeoutMs
    }
  }
}

/** Add one argv entry exactly as typed (never split: no shell parsing anywhere). */
export function addArg(args: readonly string[], typed: string): string[] {
  return typed === '' ? [...args] : [...args, typed]
}

export function removeArg(args: readonly string[], index: number): string[] {
  return args.filter((_, i) => i !== index)
}

export function apiValuesFrom(config: ExternalPublicConfig | null): ApiFormValues {
  if (config?.kind !== 'openai') return { ...API_DEFAULTS }
  return {
    name: config.name, baseUrl: config.baseUrl, model: config.model, apiKey: '',
    systemPrompt: config.systemPrompt, stream: config.stream, timeoutSec: String(Math.round(config.timeoutMs / 1000))
  }
}

export function cliValuesFrom(config: ExternalPublicConfig | null): CliFormValues {
  if (config?.kind !== 'cli') return { ...CLI_DEFAULTS, args: [...CLI_DEFAULTS.args] }
  return {
    name: config.name, command: config.command, args: [...config.args], input: config.input,
    cwd: config.cwd, timeoutSec: String(Math.round(config.timeoutMs / 1000))
  }
}

export interface CommandChip {
  text: string
  /** The slot the turn's message goes into. */
  prompt?: boolean
}

/**
 * What the confirmation shows: the program, then every argv entry as its own
 * chip, `{prompt}` spelled out; stdin input gets a trailing chip.
 */
export function commandChips(config: Pick<ExternalCliConfig, 'command' | 'args' | 'input'>): CommandChip[] {
  const chips: CommandChip[] = [{ text: config.command }]
  for (const arg of config.args) {
    chips.push(arg.includes('{prompt}')
      ? { text: arg.split('{prompt}').join('{本轮消息}'), prompt: true }
      : { text: arg })
  }
  if (config.input === 'stdin') chips.push({ text: '标准输入 ← 本轮消息', prompt: true })
  return chips
}
