import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import type { ExternalCliConfig } from '@shared/externalAgents'
import { ExternalRunError, truncate, turnSignal } from './externalErrors'

export const PROMPT_TOKEN = '{prompt}'
/** Reply cap: a runaway command must not fill memory. */
export const MAX_STDOUT_BYTES = 4 * 1024 * 1024
export const MAX_STDERR_CHARS = 2000
/** Grace between SIGTERM and SIGKILL. */
export const KILL_GRACE_MS = 2000

export interface CliInvocation {
  file: string
  args: string[]
  /** Text written to stdin, then stdin is closed. Undefined = stdin closed empty. */
  stdin?: string
}

/**
 * Turn the template into argv. Pure: `{prompt}` is substituted inside each
 * array entry as plain text; the prompt can never add, split or quote argv
 * entries, and nothing goes through a shell.
 */
export function buildInvocation(
  config: Pick<ExternalCliConfig, 'command' | 'args' | 'input'>,
  prompt: string,
  platform: NodeJS.Platform = process.platform
): CliInvocation {
  const file = config.command.trim()
  if (!file) throw new ExternalRunError('config', '本地命令未填写')
  if (/[\0\r\n]/.test(file)) throw new ExternalRunError('config', '命令名不能含换行或空字符')
  // Windows runs .cmd/.bat through cmd.exe, which re-parses argv (BatBadBut): refuse instead of quoting.
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(file)) {
    throw new ExternalRunError('config', 'Windows 的 .cmd/.bat 会经 cmd 解析，不安全：请填 node.exe 等可执行文件，脚本路径放进参数')
  }
  if (prompt.includes('\0')) throw new ExternalRunError('config', '消息含空字符，不能作为命令参数')
  const usesArg = config.input === 'arg'
  if (usesArg && !config.args.some((arg) => arg.includes(PROMPT_TOKEN))) {
    throw new ExternalRunError('config', '参数模板里需要 {prompt}，或改为通过 stdin 传入')
  }
  // Replacer function: `$&`/`$1` in the prompt stay literal.
  const args = config.args.map((arg) => (usesArg ? arg.split(PROMPT_TOKEN).join(prompt) : arg))
  return { file, args, stdin: usesArg ? undefined : prompt }
}

/** Options handed to spawn: never a shell, no window on Windows. */
export function spawnOptions(cwd: string | undefined, env: NodeJS.ProcessEnv = process.env): SpawnOptions {
  return {
    cwd: cwd || undefined,
    env,
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  }
}

export type SpawnLike = (file: string, args: string[], options: SpawnOptions) => ChildProcess

export interface CliRunOptions {
  cwd?: string
  timeoutMs: number
  signal?: AbortSignal
  spawn?: SpawnLike
  /** Called with the stdout text so far as it arrives. */
  onOutput?: (text: string) => void
}

function killTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return
  child.kill('SIGTERM')
  const hard = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }, KILL_GRACE_MS)
  hard.unref?.()
}

/** Run the command; resolves with trimmed stdout on exit code 0. */
export function runCli(invocation: CliInvocation, options: CliRunOptions): Promise<string> {
  const turn = turnSignal(options.signal, options.timeoutMs)
  return new Promise<string>((resolve, reject) => {
    let child: ChildProcess
    try {
      child = (options.spawn ?? (nodeSpawn as SpawnLike))(invocation.file, invocation.args, spawnOptions(options.cwd))
    } catch {
      turn.dispose()
      reject(new ExternalRunError('process', `无法启动命令 ${invocation.file}`))
      return
    }
    const out: Buffer[] = []
    let outBytes = 0
    let overflow = false
    let stderr = ''
    let settled = false
    const finish = (error: ExternalRunError | null, text = '') => {
      if (settled) return
      settled = true
      turn.dispose()
      turn.signal.removeEventListener('abort', onAbort)
      if (error) reject(error)
      else resolve(text)
    }
    const onAbort = () => {
      killTree(child)
      finish(turn.reason())
    }
    turn.signal.addEventListener('abort', onAbort, { once: true })
    if (turn.signal.aborted) onAbort()

    child.stdout?.on('data', (chunk: Buffer) => {
      if (overflow) return
      outBytes += chunk.length
      if (outBytes > MAX_STDOUT_BYTES) {
        overflow = true
        killTree(child)
        finish(new ExternalRunError('process', `命令输出超过 ${MAX_STDOUT_BYTES / 1024 / 1024} MB，已停止`))
        return
      }
      out.push(chunk)
      options.onOutput?.(Buffer.concat(out).toString('utf8'))
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_STDERR_CHARS * 2) stderr += chunk.toString('utf8')
    })
    child.on('error', (error: NodeJS.ErrnoException) => {
      const why = error.code === 'ENOENT' ? '找不到命令' : error.code === 'EACCES' ? '没有执行权限'
        : error.code === 'EINVAL' ? '不能直接启动（Windows 的 .cmd/.bat 需改填可执行文件）' : '启动失败'
      finish(new ExternalRunError('process', `${why}：${invocation.file}`))
    })
    child.on('close', (code, signal) => {
      if (code === 0) {
        finish(null, Buffer.concat(out).toString('utf8').trim())
        return
      }
      const tail = stderr.trim() ? `\n${truncate(stderr.trim(), MAX_STDERR_CHARS)}` : ''
      const how = code === null ? `被信号 ${signal ?? '?'} 结束` : `退出码 ${code}`
      finish(new ExternalRunError('process', `命令${how}${tail}`))
    })
    child.stdin?.on('error', () => undefined) // EPIPE when the command ignores stdin
    if (invocation.stdin !== undefined) child.stdin?.end(invocation.stdin, 'utf8')
    else child.stdin?.end()
  })
}
