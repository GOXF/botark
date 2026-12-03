import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ExternalRunError } from './externalErrors'
import { MAX_STDERR_CHARS, buildInvocation, runCli, spawnOptions, type SpawnLike } from './cliRunner'
import { spawn } from 'node:child_process'

const node = process.execPath
const dir = mkdtempSync(join(tmpdir(), 'ext-cli-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('buildInvocation (template → argv, no shell)', () => {
  it('substitutes {prompt} inside one argv entry as literal text', () => {
    const evil = 'hi"; rm -rf / #$(whoami) `id` $& $1 && echo pwned | cat > x'
    const inv = buildInvocation({ command: 'claude', args: ['-p', '{prompt}', '--x={prompt}!'], input: 'arg' }, evil)
    expect(inv).toEqual({ file: 'claude', args: ['-p', evil, `--x=${evil}!`], stdin: undefined })
  })
  it('stdin mode leaves the template untouched and pipes the prompt', () => {
    const inv = buildInvocation({ command: 'tool', args: ['--read', '{prompt}'], input: 'stdin' }, 'q')
    expect(inv).toEqual({ file: 'tool', args: ['--read', '{prompt}'], stdin: 'q' })
  })
  it('rejects arg mode without a {prompt} slot, empty commands and NUL', () => {
    expect(() => buildInvocation({ command: 'x', args: ['-p'], input: 'arg' }, 'q')).toThrow(/\{prompt\}/)
    expect(() => buildInvocation({ command: ' ', args: [], input: 'stdin' }, 'q')).toThrow(ExternalRunError)
    expect(() => buildInvocation({ command: 'x', args: ['{prompt}'], input: 'arg' }, 'a\0b')).toThrow(/空字符/)
  })
  it('refuses .cmd/.bat on Windows instead of quoting for cmd.exe', () => {
    expect(() => buildInvocation({ command: 'claude.cmd', args: ['{prompt}'], input: 'arg' }, 'q', 'win32')).toThrow(/cmd/)
    expect(buildInvocation({ command: 'claude.cmd', args: ['{prompt}'], input: 'arg' }, 'q', 'linux').file).toBe('claude.cmd')
  })
  it('spawn options never enable a shell', () => {
    expect(spawnOptions('/tmp')).toMatchObject({ shell: false, cwd: '/tmp', windowsHide: true })
    expect(spawnOptions('').cwd).toBeUndefined()
  })
  it('passes argv straight to spawn (spied)', async () => {
    const calls: Parameters<SpawnLike>[] = []
    const spy: SpawnLike = (file, args, options) => { calls.push([file, args, options]); return spawn(node, ['-e', ''], options) }
    await runCli(buildInvocation({ command: 'mytool', args: ['-p', '{prompt}'], input: 'arg' }, 'a b; c'), { timeoutMs: 5000, spawn: spy })
    expect(calls[0][0]).toBe('mytool')
    expect(calls[0][1]).toEqual(['-p', 'a b; c'])
    expect(calls[0][2].shell).toBe(false)
  })
})

describe('runCli with a fake command (node -e)', () => {
  it('returns trimmed stdout and receives shell metacharacters literally', async () => {
    const evil = '$(echo pwned); `id` | cat'
    const inv = buildInvocation({ command: node, args: ['-e', 'process.stdout.write("got:" + process.argv[1] + "\\n")', '{prompt}'], input: 'arg' }, evil)
    expect(await runCli(inv, { timeoutMs: 10_000 })).toBe('got:' + evil)
  })
  it('feeds stdin mode and streams output', async () => {
    const inv = buildInvocation({ command: node, args: ['-e', 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(s.toUpperCase()))'], input: 'stdin' }, 'hello stdin')
    const seen: string[] = []
    expect(await runCli(inv, { timeoutMs: 10_000, onOutput: (t) => seen.push(t) })).toBe('HELLO STDIN')
    expect(seen.length).toBeGreaterThan(0)
  })
  it('runs in the given working directory', async () => {
    const inv = { file: node, args: ['-e', 'console.log(process.cwd())'] }
    expect(realpathSync(await runCli(inv, { cwd: dir, timeoutMs: 10_000 }))).toBe(realpathSync(dir))
  })
  it('kills on timeout', async () => {
    const started = Date.now()
    const err = await runCli({ file: node, args: ['-e', 'setInterval(()=>{},1000)'] }, { timeoutMs: 1000 }).catch((e) => e)
    expect(err).toBeInstanceOf(ExternalRunError)
    expect(err.code).toBe('timeout')
    expect(Date.now() - started).toBeLessThan(5000)
  })
  it('escalates to SIGKILL when SIGTERM is ignored', async () => {
    if (process.platform === 'win32') return // Windows has no SIGTERM handler semantics
    let child: ReturnType<typeof spawn> | undefined
    const spy: SpawnLike = (file, args, options) => (child = spawn(file, args, options))
    const err = await runCli(
      { file: node, args: ['-e', 'process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'] },
      { timeoutMs: 800, spawn: spy }
    ).catch((e) => e)
    expect(err.code).toBe('timeout')
    const signal = await new Promise((r) => child!.once('exit', (_code, sig) => r(sig)))
    expect(signal).toBe('SIGKILL')
  }, 10_000)
  it('cancels via the caller signal', async () => {
    const controller = new AbortController()
    const run = runCli({ file: node, args: ['-e', 'setInterval(()=>{},1000)'] }, { timeoutMs: 10_000, signal: controller.signal })
    setTimeout(() => controller.abort(), 200)
    expect((await run.catch((e) => e)).code).toBe('cancelled')
  })
  it('reports a non-zero exit with truncated stderr', async () => {
    const err = await runCli({ file: node, args: ['-e', `process.stderr.write("E".repeat(${MAX_STDERR_CHARS * 3}));process.exit(3)`] }, { timeoutMs: 10_000 })
      .catch((e) => e)
    expect(err.code).toBe('process')
    expect(err.message).toMatch(/退出码 3/)
    expect(err.message).toMatch(/已截断/)
    expect(err.message.length).toBeLessThan(MAX_STDERR_CHARS + 200)
  })
  it('reports a missing command', async () => {
    const err = await runCli({ file: join(dir, 'definitely-missing-cmd'), args: [] }, { timeoutMs: 5000 }).catch((e) => e)
    expect(err.code).toBe('process')
    expect(err.message).toMatch(/找不到命令/)
  })
})
