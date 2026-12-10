/**
 * GOXF #78: the real SSH link (ssh2, MIT). Opens an SFTP channel only — no exec, no shell, no
 * port forwarding. Kept apart from sshWorkspace.ts so tests drive the backend with an in-memory
 * SFTP fake and never load ssh2.
 */
import { Client, type SFTPWrapper, type Stats } from 'ssh2'
import { hostKeyInfo, type SftpLike, type SftpStats, type SshConnector, type SshLink } from './sshWorkspace'

const READ_CHUNK = 64 * 1024

function stats(s: Stats): SftpStats {
  return {
    size: Number(s.size) || 0,
    mode: Number(s.mode) || 0,
    isDirectory: () => s.isDirectory(),
    isFile: () => s.isFile(),
    isSymbolicLink: () => s.isSymbolicLink()
  }
}

const call = <T>(fn: (cb: (err: Error | undefined | null, value: T) => void) => void) =>
  new Promise<T>((resolve, reject) => fn((err, value) => (err ? reject(err) : resolve(value))))

function wrap(sftp: SFTPWrapper): SftpLike {
  const readFile = async (path: string, maxBytes: number): Promise<Buffer> => {
    const handle = await call<Buffer>((cb) => sftp.open(path, 'r', cb))
    try {
      const chunks: Buffer[] = []
      let used = 0
      for (;;) {
        const buffer = Buffer.alloc(READ_CHUNK)
        const bytes = await new Promise<number>((resolve, reject) =>
          sftp.read(handle, buffer, 0, READ_CHUNK, used, (err, n) => (err ? reject(err) : resolve(n))))
        if (!bytes) break
        chunks.push(buffer.subarray(0, bytes))
        used += bytes
        if (used > maxBytes) throw new Error(`File exceeds ${Math.round(maxBytes / 1024)} KiB`)
      }
      return Buffer.concat(chunks, used)
    } finally {
      await call<void>((cb) => sftp.close(handle, (err) => cb(err, undefined))).catch(() => undefined)
    }
  }
  const posixRename = (from: string, to: string) =>
    call<void>((cb) => sftp.ext_openssh_rename(from, to, (err) => cb(err, undefined)))
  return {
    realpath: (path) => call<string>((cb) => sftp.realpath(path, cb)),
    stat: async (path) => stats(await call<Stats>((cb) => sftp.stat(path, cb))),
    lstat: async (path) => stats(await call<Stats>((cb) => sftp.lstat(path, cb))),
    readdir: async (path) =>
      (await call<Array<{ filename: string; attrs: Stats }>>((cb) => sftp.readdir(path, cb)))
        .map((e) => ({ filename: e.filename, attrs: stats(e.attrs) })),
    readFile,
    writeFile: (path, data, mode) => call<void>((cb) => sftp.writeFile(path, data, { mode }, (err) => cb(err, undefined))),
    rename: async (from, to) => {
      try {
        await posixRename(from, to)
      } catch {
        // Server without posix-rename@openssh.com: plain SFTP rename refuses an existing target.
        await call<void>((cb) => sftp.unlink(to, (err) => cb(err && (err as { code?: number }).code !== 2 ? err : undefined, undefined)))
        await call<void>((cb) => sftp.rename(from, to, (err) => cb(err, undefined)))
      }
    },
    unlink: (path) => call<void>((cb) => sftp.unlink(path, (err) => cb(err, undefined)))
  }
}

export const ssh2Connector: SshConnector = (target, secrets, verifyHost, timeoutMs) =>
  new Promise<SshLink>((resolve, reject) => {
    const client = new Client()
    const listeners: Array<() => void> = []
    let settled = false
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      client.end()
      reject(error)
    }
    client.on('error', (error) => fail(error))
    client.on('close', () => {
      if (!settled) fail(new Error('连接已关闭'))
      for (const l of listeners) l()
    })
    client.on('ready', () => {
      client.sftp((error, sftp) => {
        if (error) return fail(error)
        settled = true
        resolve({ sftp: wrap(sftp), close: () => client.end(), onClose: (l) => listeners.push(l) })
      })
    })
    try {
      client.connect({
        host: target.host,
        port: target.port,
        username: target.username,
        ...(secrets.privateKey ? { privateKey: secrets.privateKey, ...(secrets.passphrase ? { passphrase: secrets.passphrase } : {}) } : {}),
        ...(secrets.password ? { password: secrets.password } : {}),
        tryKeyboard: false,
        readyTimeout: timeoutMs,
        keepaliveInterval: 15_000,
        keepaliveCountMax: 2,
        hostVerifier: (key: Buffer) => verifyHost(hostKeyInfo(key))
      })
    } catch (error) {
      // ssh2 throws synchronously on a malformed private key; its message carries no key material.
      fail(error instanceof Error ? new Error(/key/i.test(error.message) ? '私钥无法解析（口令不对或格式不支持）' : error.message) : new Error(String(error)))
    }
  })
