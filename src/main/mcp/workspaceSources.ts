/**
 * GOXF #78 资料来源存档：workspace-sources.json in BotArkData (userData).
 *   - SSH bindings per scope: host / port / user / root / read-only, and the password or private
 *     key ENCRYPTED with Electron safeStorage (refuses to save when safeStorage is unavailable);
 *   - trusted host keys per host:port (first-connect confirm, refuse on change);
 *   - per-scope read-only switch for a local folder (local folders are writable by default).
 * Nothing here goes to rooms.json, a prompt, a member or a log.
 */
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, safeStorage } from 'electron'
import { createMutex } from '@shared/proxyPool'
import { readJsonFile, writeJsonAtomic } from '../jsonFile'
import type { HostKeyInfo, SshSecrets } from './sshWorkspace'

const STORE_FILE = 'workspace-sources.json'
const withLock = createMutex()

export interface StoredSshSource {
  host: string
  port: number
  username: string
  root: string
  readOnly: boolean
  auth: 'key' | 'password'
  /** safeStorage ciphertext (base64) of {@link SshSecrets}. */
  credEnc: string
  updatedAtMs: number
}

export interface KnownHostRecord extends HostKeyInfo {
  trustedAtMs: number
}

interface SourcesFile {
  version: 1
  ssh: Record<string, StoredSshSource>
  knownHosts: Record<string, KnownHostRecord>
  localReadOnly: Record<string, boolean>
}

const empty = (): SourcesFile => ({ version: 1, ssh: {}, knownHosts: {}, localReadOnly: {} })

function valid(raw: unknown): boolean {
  const o = raw as Partial<SourcesFile> | null
  return Boolean(o && o.version === 1 && o.ssh && typeof o.ssh === 'object' && o.knownHosts && typeof o.knownHosts === 'object')
}

function userDataDir(): string {
  try {
    const dir = app?.getPath?.('userData')
    if (dir) return dir
  } catch {
    /* tests */
  }
  return process.env['BOTARK_TEST_USER_DATA'] || join(tmpdir(), 'botark-mcp-test')
}

export function getSourcesPath(): string {
  return join(userDataDir(), STORE_FILE)
}

function read(): SourcesFile {
  const raw = readJsonFile<SourcesFile>(getSourcesPath(), empty(), valid)
  return { ...empty(), ...raw, localReadOnly: raw.localReadOnly ?? {} }
}

function write(data: SourcesFile): void {
  writeJsonAtomic(getSourcesPath(), data, 0o600)
}

export const hostKey = (host: string, port: number) => `${host.trim().toLowerCase()}:${port}`

async function encryptionAvailable(): Promise<boolean> {
  try {
    if (typeof safeStorage?.isAsyncEncryptionAvailable === 'function') return await safeStorage.isAsyncEncryptionAvailable()
    if (typeof safeStorage?.isEncryptionAvailable === 'function') return safeStorage.isEncryptionAvailable()
  } catch {
    /* unavailable */
  }
  return false
}

export async function encryptSecrets(secrets: SshSecrets): Promise<string> {
  if (!(await encryptionAvailable())) {
    throw new Error('系统钥匙串加密（safeStorage）当前不可用，已拒绝明文保存服务器密码或私钥')
  }
  const plain = JSON.stringify(secrets)
  if (typeof safeStorage.encryptStringAsync === 'function') return (await safeStorage.encryptStringAsync(plain)).toString('base64')
  return safeStorage.encryptString(plain).toString('base64')
}

export async function decryptSecrets(enc: string): Promise<SshSecrets> {
  if (!(await encryptionAvailable())) throw new Error('系统钥匙串加密（safeStorage）当前不可用，无法解密服务器凭据')
  const buf = Buffer.from(enc, 'base64')
  const plain = typeof safeStorage.decryptStringAsync === 'function'
    ? (await safeStorage.decryptStringAsync(buf)).result
    : safeStorage.decryptString(buf)
  const parsed = JSON.parse(plain) as unknown
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('已加密的服务器凭据格式损坏')
  return parsed as SshSecrets
}

export async function loadSources(): Promise<{
  ssh: Map<string, StoredSshSource>
  localReadOnly: Map<string, boolean>
}> {
  return withLock(async () => {
    const raw = read()
    return {
      ssh: new Map(Object.entries(raw.ssh)),
      localReadOnly: new Map(Object.entries(raw.localReadOnly).filter(([, v]) => v === true))
    }
  })
}

export async function saveSshSource(scopeId: string, source: StoredSshSource | undefined): Promise<void> {
  return withLock(async () => {
    const raw = read()
    if (source) raw.ssh[scopeId] = source
    else delete raw.ssh[scopeId]
    write(raw)
  })
}

export async function saveLocalReadOnly(scopeId: string, readOnly: boolean): Promise<void> {
  return withLock(async () => {
    const raw = read()
    if (readOnly) raw.localReadOnly[scopeId] = true
    else delete raw.localReadOnly[scopeId]
    write(raw)
  })
}

export async function removeScopeSources(scopeId: string): Promise<void> {
  return withLock(async () => {
    const raw = read()
    if (!(scopeId in raw.ssh) && !(scopeId in raw.localReadOnly)) return
    delete raw.ssh[scopeId]
    delete raw.localReadOnly[scopeId]
    write(raw)
  })
}

/** Synchronous read for the host verifier (it runs inside the SSH handshake). */
export function knownHostSync(host: string, port: number): KnownHostRecord | undefined {
  return read().knownHosts[hostKey(host, port)]
}

export async function trustHost(host: string, port: number, key: HostKeyInfo): Promise<void> {
  return withLock(async () => {
    const raw = read()
    raw.knownHosts[hostKey(host, port)] = { keyType: key.keyType, fingerprint: key.fingerprint, trustedAtMs: Date.now() }
    write(raw)
  })
}
