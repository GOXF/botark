import { describe, expect, it } from 'vitest'
import { cliFingerprint } from '@shared/externalAgents'
import {
  API_DEFAULTS, CLI_DEFAULTS, WINDOWS_SCRIPT_ERROR, addArg, apiDraft, apiValuesFrom, cliDraft, cliValuesFrom,
  commandChips, isAllowedBaseUrl, parseTimeoutSec, removeArg
} from './externalForm'

describe('externalForm', () => {
  it('parses timeouts in seconds within main limits', () => {
    expect(parseTimeoutSec('120')).toBe(120_000)
    expect(parseTimeoutSec(' 300 秒 ')).toBe(300_000)
    expect(parseTimeoutSec('0')).toBeUndefined()
    expect(parseTimeoutSec('1801')).toBeUndefined()
    expect(parseTimeoutSec('abc')).toBeUndefined()
  })

  it('accepts https or loopback http only', () => {
    expect(isAllowedBaseUrl('https://api.deepseek.com/v1')).toBe(true)
    expect(isAllowedBaseUrl('http://127.0.0.1:11434/v1')).toBe(true)
    expect(isAllowedBaseUrl('http://api.example.com/v1')).toBe(false)
    expect(isAllowedBaseUrl('https://u:p@api.example.com')).toBe(false)
    expect(isAllowedBaseUrl('not a url')).toBe(false)
  })

  it('builds an OpenAI draft; the key is sent only when typed', () => {
    const ok = apiDraft({ ...API_DEFAULTS, baseUrl: ' https://api.deepseek.com/v1 ', model: 'deepseek-chat', apiKey: ' sk-1 ' })
    expect(ok).toEqual({ ok: true, draft: expect.objectContaining({
      kind: 'openai', name: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-1', stream: true, timeoutMs: 120_000
    }) })
    const keep = apiDraft({ ...API_DEFAULTS, baseUrl: 'https://x.dev/v1', model: 'm' })
    expect(keep.ok && 'apiKey' in keep.draft).toBe(false)
    expect(apiDraft({ ...API_DEFAULTS, model: 'm' })).toEqual({ ok: false, error: '请填写 API 地址' })
    expect(apiDraft({ ...API_DEFAULTS, baseUrl: 'https://x.dev', model: 'm', apiKey: 'sk 中' }).ok).toBe(false)
  })

  it('builds a CLI draft and refuses .cmd/.bat on Windows only', () => {
    const base = { ...CLI_DEFAULTS, command: 'claude' }
    expect(cliDraft(base, 'linux')).toEqual({ ok: true, draft: {
      kind: 'cli', name: 'claude', command: 'claude', args: ['-p', '{prompt}'], input: 'arg', cwd: '', timeoutMs: 300_000
    } })
    expect(cliDraft({ ...base, command: 'C:\\tools\\claude.cmd' }, 'win32')).toEqual({ ok: false, error: WINDOWS_SCRIPT_ERROR })
    expect(cliDraft({ ...base, command: 'run.BAT' }, 'win32').ok).toBe(false)
    expect(cliDraft({ ...base, command: 'run.cmd' }, 'darwin').ok).toBe(true)
    expect(cliDraft({ ...base, command: 'node.exe', args: ['C:\\x\\cli.js', '{prompt}'] }, 'win32').ok).toBe(true)
  })

  it('rejects a command line with arguments and a prompt that reaches nothing', () => {
    expect(cliDraft({ ...CLI_DEFAULTS, command: 'claude -p' }, 'linux').ok).toBe(false)
    expect(cliDraft({ ...CLI_DEFAULTS, command: 'claude', args: ['-p'] }, 'linux').ok).toBe(false)
    expect(cliDraft({ ...CLI_DEFAULTS, command: 'claude', args: ['-p'], input: 'stdin' }, 'linux').ok).toBe(true)
  })

  it('adds argv entries verbatim, never split', () => {
    expect(addArg(['-p'], 'a b; rm -rf ~')).toEqual(['-p', 'a b; rm -rf ~'])
    expect(addArg(['-p'], '')).toEqual(['-p'])
    expect(removeArg(['a', 'b', 'c'], 1)).toEqual(['a', 'c'])
  })

  it('round-trips saved configs into form values without the key', () => {
    const api = apiValuesFrom({ kind: 'openai', name: 'D', baseUrl: 'https://x.dev', model: 'm', systemPrompt: '', stream: false, timeoutMs: 60_000, hasApiKey: true })
    expect(api).toEqual({ ...API_DEFAULTS, name: 'D', baseUrl: 'https://x.dev', model: 'm', stream: false, timeoutSec: '60' })
    const cli = cliValuesFrom({ kind: 'cli', name: 'C', command: 'claude', args: ['-p', '{prompt}'], input: 'arg', cwd: '/w', timeoutMs: 5000, needsConfirm: false })
    expect(cli).toEqual({ name: 'C', command: 'claude', args: ['-p', '{prompt}'], input: 'arg', cwd: '/w', timeoutSec: '5' })
    expect(cliValuesFrom(null).args).not.toBe(CLI_DEFAULTS.args)
  })

  it('shows every argv slot and the stdin route in the confirmation', () => {
    expect(commandChips({ command: 'claude', args: ['-p', '{prompt}', '--x={prompt}'], input: 'arg' })).toEqual([
      { text: 'claude' }, { text: '-p' }, { text: '{本轮消息}', prompt: true }, { text: '--x={本轮消息}', prompt: true }
    ])
    expect(commandChips({ command: 'cat', args: [], input: 'stdin' }).at(-1)).toEqual({ text: '标准输入 ← 本轮消息', prompt: true })
    // The confirmation hashes the same fields main does.
    expect(cliFingerprint({ command: 'a', args: [], input: 'arg', cwd: '' })).toMatch(/^[0-9a-f]{8}$/)
  })
})
