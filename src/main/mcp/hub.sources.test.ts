/** GOXF #78 资料来源 in the workspace hub: tools per source, SSH binding, fingerprints, secrets, inheritance. */
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import type { WorkspaceFilesRequest, WorkspaceFilesResult, WorkspaceRequest, WorkspaceView } from '@shared/workspace'

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  confirm: vi.fn(),
  handle: vi.fn(),
  userDataDir: ''
}))

vi.mock('electron', () => ({
  BrowserWindow: {},
  ipcMain: { handle: mocks.handle },
  dialog: { showOpenDialog: mocks.open, showMessageBox: mocks.confirm },
  app: { getPath: () => mocks.userDataDir, isReady: () => false },
  safeStorage: {
    isEncryptionAvailable: () => true,
    // Reversible but not plain text, like the real keychain-backed cipher.
    encryptString: (plain: string) => Buffer.from('enc:' + Buffer.from(plain, 'utf8').toString('hex'), 'utf8'),
    decryptString: (buf: Buffer) => {
      const s = buf.toString('utf8')
      if (!s.startsWith('enc:')) throw new Error('invalid ciphertext')
      return Buffer.from(s.slice(4), 'hex').toString('utf8')
    }
  }
}))

vi.mock('../hermes/hermesStore', () => ({
  getHermesAccount: () => undefined,
  listHermesAccountRecords: () => [],
  readLocalHermesEnv: () => ({ baseUrl: 'http://127.0.0.1:8642', host: '127.0.0.1', port: 8642, hasApiKey: false })
}))

import { registerWorkspaceIpc, setSshConnectorForTests, stopWorkspaces, workspaceBackendFor } from './hub'
import { FakeFs, fakeServer, type FakeServer } from './sftpFake.testkit'

const sender = { mainFrame: {} }
const ev = { sender, senderFrame: sender.mainFrame }
const handler = (channel: string) => mocks.handle.mock.calls.find((c) => c[0] === channel)![1]
const request = (scope: string, req: WorkspaceRequest | { op: 'dispose' }): Promise<WorkspaceView> => handler('botark:workspace')(ev, scope, req)
const run = (scope: string, tool: string, args: Record<string, unknown>): Promise<string> =>
  handler('botark:workspace')(ev, scope, { op: 'run', tool, args, recipient: 'Tester' })
const files = (scope: string, req: WorkspaceFilesRequest): Promise<WorkspaceFilesResult> => handler('botark:workspace-files')(ev, scope, req)

const PASSWORD = 'hunter2-SECRET-pw'
let base: string
let root: string
let server: FakeServer
const names = (v: WorkspaceView) => v.tools.map((t) => t.name)
const sshInput = { host: '10.0.8.21', port: 22, username: 'botark-ro', auth: 'password' as const, password: PASSWORD, root: '/srv/app', readOnly: true }

beforeEach(async () => {
  vi.clearAllMocks()
  base = await realpath(await mkdtemp(join(tmpdir(), 'hub-sources-')))
  root = join(base, 'project')
  mocks.userDataDir = join(base, 'userdata')
  await mkdir(root, { recursive: true })
  await mkdir(mocks.userDataDir, { recursive: true })
  await writeFile(join(root, 'README.md'), '# Project\nthe readme says hi\n')
  mocks.open.mockResolvedValue({ canceled: false, filePaths: [root] })
  mocks.confirm.mockResolvedValue({ response: 1 })
  server = fakeServer(new FakeFs().file('/srv/app/README.md', 'remote readme\ntimeout: 20s\n').file('/srv/app/config/app.yaml', 'timeout: 20s\n'))
  setSshConnectorForTests(server.connector, { idleMs: 0 })
  registerWorkspaceIpc(() => ({ webContents: sender } as unknown as BrowserWindow))
})

afterEach(async () => {
  await stopWorkspaces()
  await rm(base, { recursive: true, force: true, maxRetries: 6, retryDelay: 120 }).catch(() => undefined)
})

async function bindTrustedSsh(scope: string, over: Partial<typeof sshInput> = {}) {
  const first = await request(scope, { op: 'bindSsh', ssh: { ...sshInput, ...over } })
  expect(first.pendingHost?.fingerprint).toBe(server.hostKey.fingerprint)
  return request(scope, { op: 'bindSsh', ssh: { ...sshInput, ...over, trustFingerprint: first.pendingHost!.fingerprint } })
}

describe('workspace hub · 资料来源', () => {
  it('offers no file tools while unbound, all of them for a local folder, and none of write/patch when read-only', async () => {
    const unbound = await request('chat:bot-1', { op: 'status' })
    expect(unbound.tools).toEqual([])
    expect(unbound.source).toBeUndefined()

    const local = await request('chat:bot-1', { op: 'bind', directory: root })
    expect(names(local)).toEqual(['list', 'read', 'search', 'grep', 'write', 'patch'])
    expect(local.source).toMatchObject({ kind: 'local', label: root, readOnly: false })
    expect(await run('chat:bot-1', 'grep', { path: '.', query: 'readme' })).toContain('README.md:2:the readme says hi')

    const ro = await request('chat:bot-1', { op: 'setReadOnly', readOnly: true })
    expect(names(ro)).toEqual(['list', 'read', 'search', 'grep'])
    await expect(run('chat:bot-1', 'write', { path: 'x.txt', text: 'x' })).rejects.toThrow(/只读/)
    expect((await readdir(root)).includes('x.txt')).toBe(false)
  })

  it('binds an SSH server read-only after the fingerprint is confirmed, and members only see host:/root', async () => {
    const view = await bindTrustedSsh('room-1')
    expect(names(view)).toEqual(['list', 'read', 'search', 'grep'])
    expect(view.source).toMatchObject({ kind: 'ssh', label: 'SSH：10.0.8.21:/srv/app', readOnly: true, status: 'connected' })
    expect(view.directory).toBeUndefined()
    expect(await run('room-1', 'grep', { path: 'config', query: 'timeout' })).toBe('config/app.yaml:1:timeout: 20s')
    expect(mocks.confirm.mock.calls.at(-1)![1].detail).toContain('SSH：10.0.8.21:/srv/app')
    await expect(run('room-1', 'write', { path: 'x', text: 'y' })).rejects.toThrow(/只读/)

    const rw = await request('room-1', { op: 'setReadOnly', readOnly: false })
    expect(names(rw)).toContain('patch')
    expect(await run('room-1', 'write', { path: 'notes.txt', text: 'ok' })).toBe('Saved notes.txt')
    expect(server.fs.text('/srv/app/notes.txt')).toBe('ok')

    const backend = await workspaceBackendFor('room-1')
    expect(backend).toMatchObject({ kind: 'ssh', label: 'SSH：10.0.8.21:/srv/app', readOnly: false })
    const browse = await files('room-1', { op: 'browse', path: '.' })
    expect(browse.entries?.map((e) => e.name)).toEqual(['config', 'notes.txt', 'README.md'].sort((a, b) =>
      a === 'config' ? -1 : b === 'config' ? 1 : a.localeCompare(b)))
    const peek = await files('room-1', { op: 'peek', path: 'README.md' })
    expect(Buffer.from(peek.file!.dataBase64, 'base64').toString()).toContain('remote readme')
  })

  it('refuses a changed host key, hides the file tools, and re-trusts only the newly presented key', async () => {
    await bindTrustedSsh('room-2')
    await stopWorkspaces()
    registerWorkspaceIpc(() => ({ webContents: sender } as unknown as BrowserWindow))
    server.hostKey = { keyType: 'ED25519', fingerprint: 'SHA256:attackerKey' }
    await expect(run('room-2', 'read', { path: 'README.md' })).rejects.toThrow('服务器指纹变了，已拒绝连接')
    const refused = await request('room-2', { op: 'status' })
    expect(refused.source).toMatchObject({ status: 'host-changed', presented: { fingerprint: 'SHA256:attackerKey' } })
    expect(refused.source?.known?.fingerprint).toBe('SHA256:fakeKeyOne')
    expect(refused.tools).toEqual([])
    await expect(request('room-2', { op: 'retrust', fingerprint: 'SHA256:somethingElse' })).rejects.toThrow()
    const retrusted = await request('room-2', { op: 'retrust', fingerprint: 'SHA256:attackerKey' })
    expect(retrusted.source?.status).toBe('connected')
    expect(await run('room-2', 'read', { path: 'README.md' })).toContain('remote readme')
  })

  it('keeps the password out of the store file, views, tool output and logs', async () => {
    const logs: string[] = []
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')) }))
    try {
      const view = await bindTrustedSsh('room-3')
      const listing = await run('room-3', 'list', { path: '.' })
      server.hostKey = { keyType: 'RSA', fingerprint: 'SHA256:changed' }
      const failure = await run('room-3', 'read', { path: 'README.md' }).catch((e: unknown) => String(e))
      const status = await request('room-3', { op: 'status' })
      const stored = await readFile(join(mocks.userDataDir, 'workspace-sources.json'), 'utf8')
      const registry = await readFile(join(mocks.userDataDir, 'mcp-registry.json'), 'utf8').catch(() => '')
      for (const text of [JSON.stringify(view), JSON.stringify(status), listing, failure, stored, registry, logs.join('\n'),
        JSON.stringify(mocks.confirm.mock.calls)]) {
        expect(text).not.toContain(PASSWORD)
      }
      expect(JSON.stringify(view.tools) + JSON.stringify(view.source)).not.toContain('botark-ro')
      expect(stored).toContain('credEnc')
      expect(server.secretsSeen[0]).toEqual({ password: PASSWORD })
    } finally {
      for (const s of spies) s.mockRestore()
    }
  })

  it('inherits the source of a chat or group, falls back to the default folder, and leaves bound scopes alone', async () => {
    await request('chat:bot-9', { op: 'bind', directory: root })
    const fromChat = await request('room-new', { op: 'inherit', from: 'chat:bot-9', fallbackDirectory: '/nope' })
    expect(fromChat.source).toMatchObject({ kind: 'local', label: root })

    await bindTrustedSsh('room-ssh')
    const handoff = await request('room-next', { op: 'inherit', from: 'room-ssh' })
    expect(handoff.source).toMatchObject({ kind: 'ssh', label: 'SSH：10.0.8.21:/srv/app' })
    expect(await run('room-next', 'read', { path: 'README.md' })).toContain('remote readme')

    const fallback = await request('room-default', { op: 'inherit', from: 'room-unbound', fallbackDirectory: root })
    expect(fallback.source?.label).toBe(root)
    const missing = await request('room-missing', { op: 'inherit', fallbackDirectory: join(base, 'gone') })
    expect(missing.source).toBeUndefined()
    const untouched = await request('room-ssh', { op: 'inherit', fallbackDirectory: root })
    expect(untouched.source?.kind).toBe('ssh')
  })

  it('switches between local and SSH without leaving the other behind, and unbinds cleanly', async () => {
    await bindTrustedSsh('room-4')
    const local = await request('room-4', { op: 'bind', directory: root })
    expect(local.source?.kind).toBe('local')
    expect(JSON.parse(await readFile(join(mocks.userDataDir, 'workspace-sources.json'), 'utf8')).ssh['room-4']).toBeUndefined()
    const ssh = await request('room-4', { op: 'bindSsh', ssh: sshInput })
    expect(ssh.source?.kind).toBe('ssh')
    expect(ssh.directory).toBeUndefined()
    const off = await request('room-4', { op: 'unbind' })
    expect(off.source).toBeUndefined()
    expect(off.tools).toEqual([])
  })
})
