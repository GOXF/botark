import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { DISPATCH_MCP_CHANNEL, type DispatchMcpRequest, type DispatchMcpStateView } from '@shared/dispatchMcp'

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  handle: vi.fn(),
  userDataDir: '',
  runGrokRpc: vi.fn()
}))

vi.mock('electron', () => ({
  BrowserWindow: {},
  ipcMain: { handle: mocks.handle },
  dialog: { showMessageBox: mocks.confirm },
  app: { getPath: () => mocks.userDataDir, getLocale: () => 'en-US', isReady: () => false }
}))

vi.mock('../grok/grokRpc', () => ({ runGrokRpc: mocks.runGrokRpc }))
vi.mock('../grok/grokSandAuth', () => ({
  listGrokAccountIds: () => ['acc-1'],
  loadGrokCredential: async () => ({ tokens: { accessToken: 'tok', selectedTeamId: 'team-1' } }),
  extractAccountHandleFromJwt: () => 'alice@example.com'
}))

import { resetPublicAddressForTests } from '../publicAddress/store'
import {
  registerDispatchMcpIpc,
  setDispatchProbeOptionsForTests,
  resetDispatchMcpForTests,
  setDispatchIdleTimeoutMs,
  setDispatchTunnelEnabled,
  stopDispatchConnector
} from './dispatchIpc'

const sender = { mainFrame: {} }
const win = { webContents: sender, isDestroyed: () => false }

let registeredHandler: ((event: unknown, request: DispatchMcpRequest) => Promise<unknown>) | undefined

function ipc(
  request: DispatchMcpRequest,
  eventOverride?: { sender: unknown; senderFrame: unknown }
): Promise<DispatchMcpStateView> {
  registeredHandler ??= mocks.handle.mock.calls.find((call) => call[0] === DISPATCH_MCP_CHANNEL)?.[1]
  if (!registeredHandler) throw new Error('IPC handler not registered')
  return registeredHandler(eventOverride ?? { sender, senderFrame: sender.mainFrame }, request) as Promise<DispatchMcpStateView>
}

describe('dispatch MCP IPC controller', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'botark-dispatch-ipc-'))
    mocks.userDataDir = tempDir
    mocks.handle.mockReset()
    mocks.confirm.mockReset()
    mocks.confirm.mockResolvedValue({ response: 1 })
    mocks.runGrokRpc.mockReset()
    resetDispatchMcpForTests()
    resetPublicAddressForTests()
    setDispatchTunnelEnabled(false)
    setDispatchIdleTimeoutMs(15 * 60 * 1000)
    registerDispatchMcpIpc(() => win as unknown as BrowserWindow)
  })

  afterEach(async () => {
    setDispatchIdleTimeoutMs(15 * 60 * 1000)
    await stopDispatchConnector()
    resetDispatchMcpForTests()
    await rm(tempDir, { recursive: true, force: true })
  })

  it('rejects IPC calls from non-main frames or foreign senders', async () => {
    await expect(ipc({ op: 'getState' }, { sender: {}, senderFrame: sender.mainFrame })).rejects.toThrow(
      'Desktop window required'
    )
    await expect(ipc({ op: 'getState' }, { sender, senderFrame: {} })).rejects.toThrow('Desktop window required')
  })

  it('requires an allowlist and user consent before starting, and auto-closes when idle', async () => {
    const empty = await ipc({ op: 'start' })
    expect(empty.runtime.running).toBe(false)
    expect(empty.runtime.error).toBeTruthy()
    expect(mocks.confirm).not.toHaveBeenCalled()

    await ipc({ op: 'setAllowlist', targets: [{ accountId: 'acc-1', agentId: 'agent-1' }] })
    setDispatchTunnelEnabled(true)
    mocks.confirm.mockResolvedValueOnce({ response: 0 })
    const canceled = await ipc({ op: 'start' })
    expect(canceled.runtime.running).toBe(false)
    expect(mocks.confirm).toHaveBeenCalledTimes(1)

    setDispatchTunnelEnabled(false)
    setDispatchIdleTimeoutMs(80)
    const started = await ipc({ op: 'start' })
    expect(started.runtime.running).toBe(true)
    // GOXF #122：默认地址带路径密钥（ChatGPT / Dot 选「不认证」也能用），Bearer 地址另给。
    expect(started.runtime.mcpUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp\/[A-Za-z0-9_-]{43}$/)
    expect(started.runtime.bearerUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/)
    expect(started.token).toMatch(/^[A-Za-z0-9_-]{43}$/)

    await new Promise((resolve) => setTimeout(resolve, 150))
    const after = await ipc({ op: 'getState' })
    expect(after.runtime.running).toBe(false)
  })

  it('rotates tokens and invalidates the previous token immediately', async () => {
    await ipc({ op: 'setAllowlist', targets: [{ accountId: 'acc-1', agentId: 'agent-1' }] })
    const started = await ipc({ op: 'start' })
    const firstToken = started.token!

    const beforeRotate = await fetch(started.runtime.bearerUrl!, {
      method: 'POST',
      headers: { Authorization: `Bearer ${firstToken}` },
      body: '{}'
    })
    expect(beforeRotate.status).not.toBe(401)

    const rotated = await ipc({ op: 'rotateToken' })
    expect(rotated.token).toBeTruthy()
    expect(rotated.token).not.toBe(firstToken)

    const oldTokenRes = await fetch(started.runtime.bearerUrl!, {
      method: 'POST',
      headers: { Authorization: `Bearer ${firstToken}` },
      body: '{}'
    })
    expect(oldTokenRes.status).toBe(401)

    const revealed = await ipc({ op: 'revealToken' })
    expect(revealed.token).toBe(rotated.token)
  })

  // GOXF #122 路径密钥 / 公网地址
  const initialize = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } }
  })
  const mcpHeaders = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }

  it('accepts the path-key URL without a Bearer header and invalidates it on rotatePathKey', async () => {
    await ipc({ op: 'setAllowlist', targets: [{ accountId: 'acc-1', agentId: 'agent-1' }] })
    const started = await ipc({ op: 'start' })
    const oldUrl = started.runtime.mcpUrl!
    const ok = await fetch(oldUrl, { method: 'POST', headers: mcpHeaders, body: initialize })
    expect(ok.status).toBe(200)

    const bad = await fetch(`${started.runtime.bearerUrl}/${'x'.repeat(43)}`, { method: 'POST', headers: mcpHeaders, body: initialize })
    expect(bad.status).toBe(404)

    const rotated = await ipc({ op: 'rotatePathKey' })
    expect(rotated.runtime.mcpUrl).not.toBe(oldUrl)
    const stale = await fetch(oldUrl, { method: 'POST', headers: mcpHeaders, body: initialize })
    expect(stale.status).toBe(404)
    const fresh = await fetch(rotated.runtime.mcpUrl!, { method: 'POST', headers: mcpHeaders, body: initialize })
    expect(fresh.status).toBe(200)
  })

  it('keeps the same path key across connector restarts in one session', async () => {
    await ipc({ op: 'setAllowlist', targets: [{ accountId: 'acc-1', agentId: 'agent-1' }] })
    const first = await ipc({ op: 'start' })
    const key = first.runtime.mcpUrl!.split('/mcp/')[1]
    await ipc({ op: 'stop' })
    const second = await ipc({ op: 'start' })
    expect(second.runtime.mcpUrl!.split('/mcp/')[1]).toBe(key)
  })

  it('validates public address settings and reports them in state', async () => {
    const bad = await ipc({ op: 'setPublicAddress', address: { mode: 'custom' } })
    expect(bad.runtime.error).toContain('公网基地址')
    expect(bad.publicAddress?.mode).toBe('temporary')

    const badUrl = await ipc({ op: 'setPublicAddress', address: { mode: 'custom', customBaseUrl: 'ftp://x.com' } })
    expect(badUrl.runtime.error).toBeTruthy()

    const okCustom = await ipc({
      op: 'setPublicAddress',
      address: { mode: 'custom', customBaseUrl: 'https://mcp.example.com/', localPort: 18080 }
    })
    expect(okCustom.runtime.error).toBeUndefined()
    expect(okCustom.publicAddress).toMatchObject({ mode: 'custom', customBaseUrl: 'https://mcp.example.com', localPort: 18080 })

    const badToken = await ipc({ op: 'setNgrokAuthtoken', token: 'has spaces in it' })
    expect(badToken.runtime.error).toContain('authtoken')
    const token = await ipc({ op: 'setNgrokAuthtoken', token: '2abcDEF_ghi-123' })
    expect(token.publicAddress?.ngrokTokenSet).toBe(true)
    expect(JSON.stringify(token)).not.toContain('2abcDEF_ghi-123')
  })

  it('stops a running connector when the address mode changes', async () => {
    await ipc({ op: 'setAllowlist', targets: [{ accountId: 'acc-1', agentId: 'agent-1' }] })
    await ipc({ op: 'start' })
    const changed = await ipc({ op: 'setPublicAddress', address: { mode: 'ngrok' } })
    expect(changed.runtime.running).toBe(false)
    expect(changed.runtime.error).toBeTruthy()
  })

  it('probes the running connector through its public base', async () => {
    setDispatchProbeOptionsForTests({ attempts: 1, timeoutMs: 3000 })
    await ipc({ op: 'setAllowlist', targets: [{ accountId: 'acc-1', agentId: 'agent-1' }] })
    await ipc({ op: 'start' })
    const tested = await ipc({ op: 'testPublicAddress' })
    expect(tested.test?.ok).toBe(true)
    expect(tested.test?.publicBase).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
    setDispatchProbeOptionsForTests({})
  })
})
