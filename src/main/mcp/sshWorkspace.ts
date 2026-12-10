/**
 * GOXF #78 SSH 服务器作为工作区（GX-022）。
 *
 * A bound SSH server serves the same file tools as a local folder (list / read / search / grep,
 * plus write / patch when it is not read-only) over SFTP only: no remote command is ever run.
 *
 * Safety model:
 *   - every path is resolved against the bound root, then realpath'ed ON THE SERVER and checked
 *     again, so `..` and symlinks cannot leave the root;
 *   - the host key fingerprint must match the one the user trusted; an unknown key or a changed
 *     key refuses the connection (HostKeyError) before any credential is used for file access;
 *   - credentials only live in memory here (decrypted on demand by the caller) and are never put in
 *     an error message, a log line or anything a member can see;
 *   - 20 s connect / operation timeout, one automatic reconnect after a dropped link, and the link
 *     closes itself after 10 minutes without use.
 */
import { randomUUID, createHash } from 'node:crypto'
import { posix } from 'node:path'
import { decodeText, GREP_MAX_FILE_BYTES, grepTree, grepTreeHits, type GrepEntry, type GrepHit, type GrepTree } from './workspaceGrep'

export const SSH_TIMEOUT_MS = 20_000
export const SSH_IDLE_MS = 10 * 60_000
const MAX_READ_BYTES = 96 * 1024
const SEARCH_EXCLUDED = new Set(['.git', 'node_modules', 'dist', 'out', '.next', 'target'])

export interface SftpStats {
  size: number
  mode: number
  isDirectory(): boolean
  isFile(): boolean
  isSymbolicLink(): boolean
}

/** The slice of an SFTP session the backend needs (ssh2's SFTPWrapper, promisified; a fake in tests). */
export interface SftpLike {
  realpath(path: string): Promise<string>
  stat(path: string): Promise<SftpStats>
  lstat(path: string): Promise<SftpStats>
  readdir(path: string): Promise<Array<{ filename: string; attrs: SftpStats }>>
  /** Whole file, refusing anything longer than maxBytes. */
  readFile(path: string, maxBytes: number): Promise<Buffer>
  writeFile(path: string, data: Buffer, mode: number): Promise<void>
  /** Replace `to` atomically when the server supports it. */
  rename(from: string, to: string): Promise<void>
  unlink(path: string): Promise<void>
}

export interface SshTarget {
  host: string
  port: number
  username: string
  /** Remote absolute directory the members are confined to. */
  root: string
  readOnly: boolean
}

export interface SshSecrets {
  password?: string
  privateKey?: string
  passphrase?: string
}

export interface HostKeyInfo {
  keyType: string
  fingerprint: string
}

export interface SshLink {
  sftp: SftpLike
  close(): void
  onClose(listener: () => void): void
}

export type SshConnector = (
  target: SshTarget,
  secrets: SshSecrets,
  verifyHost: (key: HostKeyInfo) => boolean,
  timeoutMs: number
) => Promise<SshLink>

export class HostKeyError extends Error {
  constructor(
    readonly kind: 'unknown' | 'changed',
    readonly presented: HostKeyInfo,
    readonly known?: HostKeyInfo
  ) {
    super(kind === 'unknown' ? '第一次连接这台服务器，请先确认主机指纹' : '服务器指纹变了，已拒绝连接')
    this.name = 'HostKeyError'
  }
}

/** OpenSSH-style fingerprint of a raw (wire format) host key: `SHA256:<base64 without padding>`. */
export function hostKeyFingerprint(key: Buffer): string {
  return 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '')
}

/** Key type from the wire-format key ("ssh-ed25519" → "ED25519"). */
export function hostKeyType(key: Buffer): string {
  try {
    const len = key.readUInt32BE(0)
    const name = key.subarray(4, 4 + len).toString('ascii')
    if (name === 'ssh-ed25519') return 'ED25519'
    if (name === 'ssh-rsa') return 'RSA'
    if (name.startsWith('ecdsa-')) return 'ECDSA'
    return name.toUpperCase() || 'UNKNOWN'
  } catch {
    return 'UNKNOWN'
  }
}

export function hostKeyInfo(key: Buffer): HostKeyInfo {
  return { keyType: hostKeyType(key), fingerprint: hostKeyFingerprint(key) }
}

/** What members (and logs) may see of a server: never the user name or a secret. */
export function sshLabel(target: Pick<SshTarget, 'host' | 'root'>): string {
  return `SSH：${target.host}:${target.root}`
}

export function withinRemote(root: string, path: string): boolean {
  if (root === '/') return path.startsWith('/')
  return path === root || path.startsWith(root + '/')
}

function assertWithin(root: string, path: string): void {
  if (!withinRemote(root, path)) throw new Error('Path is outside the selected workspace')
}

function field(args: Record<string, unknown>, key: string): string {
  const value = args[key]
  if (typeof value !== 'string') throw new Error(`Expected text for ${key}`)
  return value
}

function withTimeout<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error(`${what}超时（${Math.round(ms / 1000)} 秒）`), { code: 'ETIMEDOUT' })), ms)
    work.then((v) => { clearTimeout(timer); resolve(v) }, (e) => { clearTimeout(timer); reject(e) })
  })
}

/** Turn an SFTP / transport error into a message without anything identifying beyond the path. */
function cleanError(error: unknown): Error {
  if (error instanceof HostKeyError) return error
  const e = error as { code?: number | string; message?: string }
  if (e?.code === 2) return new Error('No such file or folder')
  if (e?.code === 3) return new Error('Permission denied on the server')
  const message = e?.message ? String(e.message) : String(error)
  return Object.assign(new Error(message), typeof e?.code === 'string' ? { code: e.code } : {})
}

const DROP_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ECONNABORTED', 'ERR_STREAM_DESTROYED'])

export interface SshSessionOptions {
  connector: SshConnector
  secrets: () => Promise<SshSecrets>
  /** The fingerprint the user trusted for this host:port, if any. */
  knownHost: () => HostKeyInfo | undefined
  timeoutMs?: number
  idleMs?: number
}

interface LiveLink {
  link: SshLink
  root: string
  closed: boolean
}

export class SshSession {
  private live?: Promise<LiveLink>
  private current?: LiveLink
  private idleTimer?: ReturnType<typeof setTimeout>
  private disposed = false
  /** The key the server presented on the latest connection attempt. */
  lastPresented?: HostKeyInfo
  connected = false

  constructor(readonly target: SshTarget, private readonly options: SshSessionOptions) {}

  get label(): string {
    return sshLabel(this.target)
  }

  private get timeoutMs(): number {
    return this.options.timeoutMs ?? SSH_TIMEOUT_MS
  }

  private touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    const idle = this.options.idleMs ?? SSH_IDLE_MS
    if (idle <= 0) return
    this.idleTimer = setTimeout(() => this.disconnect(), idle)
    this.idleTimer.unref?.()
  }

  /** Close the link (it reconnects on the next call unless disposed). */
  disconnect(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = undefined
    const live = this.live
    this.live = undefined
    this.current = undefined
    this.connected = false
    void live?.then((l) => { l.closed = true; l.link.close() }, () => undefined)
  }

  dispose(): void {
    this.disposed = true
    this.disconnect()
  }

  private async connect(): Promise<LiveLink> {
    if (this.disposed) throw new Error('工作区已关闭')
    const known = this.options.knownHost()
    let refused: HostKeyError | undefined
    const verify = (key: HostKeyInfo) => {
      this.lastPresented = key
      if (!known) refused = new HostKeyError('unknown', key)
      else if (known.fingerprint !== key.fingerprint) refused = new HostKeyError('changed', key, known)
      return !refused
    }
    let link: SshLink
    try {
      link = await withTimeout(
        this.options.secrets().then((secrets) => this.options.connector(this.target, secrets, verify, this.timeoutMs)),
        this.timeoutMs,
        '连接服务器'
      )
    } catch (error) {
      throw refused ?? cleanError(error)
    }
    if (refused) {
      link.close()
      throw refused
    }
    const live: LiveLink = { link, root: '', closed: false }
    link.onClose(() => {
      live.closed = true
      if (this.current === live) {
        this.current = undefined
        this.live = undefined
        this.connected = false
      }
    })
    try {
      const root = await withTimeout(link.sftp.realpath(this.target.root), this.timeoutMs, '读取根目录')
      const info = await withTimeout(link.sftp.stat(root), this.timeoutMs, '读取根目录')
      if (!info.isDirectory()) throw new Error('根目录不是文件夹')
      live.root = root
    } catch (error) {
      link.close()
      throw error instanceof Error && error.message === '根目录不是文件夹' ? error : new Error('根目录不可用：' + cleanError(error).message)
    }
    this.current = live
    this.connected = true
    return live
  }

  private ensure(): Promise<LiveLink> {
    if (!this.live) {
      const attempt = this.connect()
      this.live = attempt
      attempt.catch(() => {
        if (this.live === attempt) this.live = undefined
      })
    }
    return this.live
  }

  /** Check the server is reachable and its fingerprint is the trusted one. */
  async check(): Promise<void> {
    await this.ensure()
    this.touch()
  }

  /** Run one SFTP job; a dropped link reconnects once and retries. */
  async withSftp<T>(job: (sftp: SftpLike, root: string) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const live = await this.ensure()
      try {
        const result = await withTimeout(job(live.link.sftp, live.root), this.timeoutMs, '服务器操作')
        this.touch()
        return result
      } catch (error) {
        const code = (error as { code?: unknown })?.code
        const dropped = live.closed || (typeof code === 'string' && DROP_CODES.has(code))
        if (dropped) {
          if (this.current === live) this.disconnect()
          if (attempt === 0) continue
        }
        throw cleanError(error)
      }
    }
  }

  /** Resolve a member path to a canonical remote path inside the root (server-side realpath). */
  private static async inside(sftp: SftpLike, root: string, rel: string): Promise<string> {
    const path = posix.resolve(root, rel.replace(/\\/g, '/'))
    assertWithin(root, path)
    const canonical = await sftp.realpath(path)
    assertWithin(root, canonical)
    return canonical
  }

  private static relOf(root: string, path: string): string {
    return posix.relative(root, path) || '.'
  }

  private static tree(sftp: SftpLike, root: string): GrepTree {
    return {
      async kind(rel) {
        const info = await sftp.stat(await SshSession.inside(sftp, root, rel))
        return { directory: info.isDirectory(), file: info.isFile(), size: info.size }
      },
      async list(rel) {
        const dir = await SshSession.inside(sftp, root, rel)
        const out: GrepEntry[] = []
        for (const item of await sftp.readdir(dir)) {
          if (item.filename === '.' || item.filename === '..') continue
          let attrs = item.attrs
          if (attrs.isSymbolicLink()) {
            try {
              attrs = await sftp.stat(await SshSession.inside(sftp, root, posix.join(rel, item.filename)))
            } catch {
              continue
            }
          }
          out.push({ name: item.filename, directory: attrs.isDirectory(), file: attrs.isFile(), size: attrs.size })
        }
        return out
      },
      async read(rel) {
        return sftp.readFile(await SshSession.inside(sftp, root, rel), GREP_MAX_FILE_BYTES)
      }
    }
  }

  /** Same contract as the local `workspaceFile`. */
  async run(name: string, args: Record<string, unknown>, assertCurrent?: () => void): Promise<string> {
    const rel = field(args, 'path')
    if ((name === 'write' || name === 'patch') && this.target.readOnly) throw new Error('这台服务器是只读的，不能写入')
    return this.withSftp(async (sftp, root) => {
      if (name === 'write' || name === 'patch') return SshSession.edit(sftp, root, name, rel, args, assertCurrent)
      const canonical = await SshSession.inside(sftp, root, rel)
      if (name === 'read') {
        const info = await sftp.stat(canonical)
        if (!info.isFile() || info.size > MAX_READ_BYTES) throw new Error('Select a text file of at most 96 KiB')
        const text = decodeText(await sftp.readFile(canonical, MAX_READ_BYTES))
        if (text === undefined) throw new Error('Select a UTF-8 text file')
        return text
      }
      if (name === 'grep') return grepTree(SshSession.tree(sftp, root), SshSession.relOf(root, canonical), field(args, 'query'))
      if (name !== 'list' && name !== 'search') throw new Error('Unknown workspace tool')
      const query = name === 'search' ? field(args, 'query').toLowerCase() : ''
      const entries: string[] = []
      const dirs = [canonical]
      let visited = 0
      while (dirs.length) {
        const dir = dirs.pop()!
        for (const item of await sftp.readdir(dir)) {
          if (item.filename === '.' || item.filename === '..') continue
          const isDir = item.attrs.isDirectory()
          if (name === 'search' && isDir && SEARCH_EXCLUDED.has(item.filename)) continue
          const path = posix.join(dir, item.filename)
          if (item.filename.toLowerCase().includes(query)) entries.push(SshSession.relOf(root, path) + (isDir ? '/' : ''))
          if (name === 'search' && isDir) dirs.push(path)
          if (++visited >= 5000 || entries.length >= 200) return [...entries, '… (listing truncated)'].join('\n')
        }
      }
      return entries.sort().join('\n')
    })
  }

  private static async edit(
    sftp: SftpLike,
    root: string,
    name: string,
    rel: string,
    args: Record<string, unknown>,
    assertCurrent?: () => void
  ): Promise<string> {
    assertCurrent?.()
    const path = posix.resolve(root, rel.replace(/\\/g, '/'))
    assertWithin(root, path)
    if (path === root) throw new Error('Select a file inside the workspace')
    const parent = await sftp.realpath(posix.dirname(path))
    assertWithin(root, parent)
    const dest = posix.join(parent, posix.basename(path))
    const existing = await sftp.lstat(dest).catch((error: { code?: number }) => {
      if (error?.code === 2) return null
      throw error
    })
    if (existing && !existing.isFile()) throw new Error('Target must be a regular file')
    let output: string
    if (name === 'patch') {
      if (!existing) throw new Error('No such file or folder')
      if (existing.size > MAX_READ_BYTES) throw new Error('Select a text file of at most 96 KiB')
      const source = decodeText(await sftp.readFile(dest, MAX_READ_BYTES))
      if (source === undefined) throw new Error('Select a UTF-8 text file')
      const before = field(args, 'before')
      const at = source.indexOf(before)
      if (!before || at < 0 || source.indexOf(before, at + 1) !== -1) throw new Error('Patch must match exactly once')
      output = source.slice(0, at) + field(args, 'after') + source.slice(at + before.length)
    } else output = field(args, 'text')
    if (Buffer.byteLength(output) > MAX_READ_BYTES) throw new Error('Output exceeds 96 KiB')
    const tmp = posix.join(parent, '.botark-' + randomUUID())
    await sftp.writeFile(tmp, Buffer.from(output, 'utf8'), existing ? existing.mode & 0o777 : 0o600)
    try {
      if ((await sftp.realpath(parent)) !== parent) throw new Error('Workspace directory changed during edit')
      assertCurrent?.()
      await sftp.rename(tmp, dest)
    } catch (error) {
      await sftp.unlink(tmp).catch(() => undefined)
      throw error
    }
    return `Saved ${posix.relative(root, dest)}`
  }

  /** The user's own 「资料」 browser: entries of one folder (no approval: it is the user looking). */
  async browse(rel: string): Promise<Array<{ name: string; path: string; directory: boolean; size: number }>> {
    return this.withSftp(async (sftp, root) => {
      const tree = SshSession.tree(sftp, root)
      const dir = SshSession.relOf(root, await SshSession.inside(sftp, root, rel))
      return (await tree.list(dir)).map((e) => ({
        name: e.name,
        path: dir === '.' ? e.name : `${dir}/${e.name}`,
        directory: e.directory,
        size: e.size
      }))
    })
  }

  async peek(rel: string, maxBytes: number): Promise<{ name: string; size: number; data: Buffer }> {
    return this.withSftp(async (sftp, root) => {
      const canonical = await SshSession.inside(sftp, root, rel)
      const info = await sftp.stat(canonical)
      if (!info.isFile()) throw new Error('Select a file')
      if (info.size > maxBytes) throw new Error(`文件超过 ${Math.round(maxBytes / 1024 / 1024)} MiB，不能在这里打开`)
      return { name: posix.basename(canonical), size: info.size, data: await sftp.readFile(canonical, maxBytes) }
    })
  }

  async find(rel: string, query: string): Promise<{ names: string[]; hits: GrepHit[]; truncated: boolean }> {
    const names = (await this.run('search', { path: rel, query })).split('\n').filter(Boolean)
    const grep = await this.withSftp(async (sftp, root) =>
      grepTreeHits(SshSession.tree(sftp, root), SshSession.relOf(root, await SshSession.inside(sftp, root, rel)), query))
    return { names, ...grep }
  }
}
