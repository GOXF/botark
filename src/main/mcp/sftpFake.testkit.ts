/** GOXF #78 test kit: an in-memory SFTP server + SSH connector (no network, no ssh2). */
import { posix } from 'node:path'
import type { HostKeyInfo, SftpLike, SftpStats, SshConnector, SshLink, SshSecrets, SshTarget } from './sshWorkspace'

type Node =
  | { type: 'dir'; mode: number }
  | { type: 'file'; mode: number; data: Buffer }
  | { type: 'link'; target: string }

const notFound = () => Object.assign(new Error('No such file'), { code: 2 })

export class FakeFs {
  nodes = new Map<string, Node>([['/', { type: 'dir', mode: 0o755 }]])
  ops: string[] = []

  dir(path: string): this {
    const parts = path.split('/').filter(Boolean)
    let cur = ''
    for (const p of parts) {
      cur += '/' + p
      if (!this.nodes.has(cur)) this.nodes.set(cur, { type: 'dir', mode: 0o755 })
    }
    return this
  }

  file(path: string, data: string | Buffer): this {
    this.dir(posix.dirname(path))
    this.nodes.set(path, { type: 'file', mode: 0o644, data: Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8') })
    return this
  }

  link(path: string, target: string): this {
    this.dir(posix.dirname(path))
    this.nodes.set(path, { type: 'link', target })
    return this
  }

  text(path: string): string | undefined {
    const n = this.nodes.get(path)
    return n?.type === 'file' ? n.data.toString('utf8') : undefined
  }

  /** Resolve every symlink (like the server's realpath). */
  resolve(path: string, depth = 0): string {
    if (depth > 20) throw notFound()
    const parts = posix.normalize(path).split('/').filter(Boolean)
    let cur = '/'
    for (let i = 0; i < parts.length; i++) {
      const next = posix.join(cur, parts[i]!)
      const node = this.nodes.get(next)
      if (!node) throw notFound()
      if (node.type === 'link') {
        const target = posix.isAbsolute(node.target) ? node.target : posix.join(cur, node.target)
        cur = this.resolve(target, depth + 1)
      } else cur = next
    }
    return cur
  }

  private stats(node: Node): SftpStats {
    const size = node.type === 'file' ? node.data.length : 0
    const mode = node.type === 'link' ? 0o777 : node.mode
    return {
      size,
      mode,
      isDirectory: () => node.type === 'dir',
      isFile: () => node.type === 'file',
      isSymbolicLink: () => node.type === 'link'
    }
  }

  sftp(): SftpLike {
    const get = (path: string) => {
      const n = this.nodes.get(path)
      if (!n) throw notFound()
      return n
    }
    return {
      realpath: async (path) => { this.ops.push('realpath ' + path); return this.resolve(path) },
      stat: async (path) => this.stats(get(this.resolve(path))),
      lstat: async (path) => this.stats(get(path)),
      readdir: async (path) => {
        this.ops.push('readdir ' + path)
        const dir = this.resolve(path)
        if (get(dir).type !== 'dir') throw notFound()
        const out: Array<{ filename: string; attrs: SftpStats }> = []
        for (const [p, n] of this.nodes) {
          if (p !== '/' && posix.dirname(p) === dir) out.push({ filename: posix.basename(p), attrs: this.stats(n) })
        }
        return out
      },
      readFile: async (path, max) => {
        this.ops.push('read ' + path)
        const n = get(this.resolve(path))
        if (n.type !== 'file') throw notFound()
        if (n.data.length > max) throw new Error('too big')
        return Buffer.from(n.data)
      },
      writeFile: async (path, data, mode) => {
        this.ops.push('write ' + path)
        const parent = this.resolve(posix.dirname(path))
        const dest = posix.join(parent, posix.basename(path))
        const existing = this.nodes.get(dest)
        if (existing?.type === 'link') throw new Error('fake refuses writing through a link')
        this.nodes.set(dest, { type: 'file', mode, data: Buffer.from(data) })
      },
      rename: async (from, to) => {
        this.ops.push('rename ' + from + ' ' + to)
        const n = get(from)
        this.nodes.delete(from)
        this.nodes.set(to, n)
      },
      unlink: async (path) => {
        get(path)
        this.nodes.delete(path)
      }
    }
  }
}

export interface FakeServer {
  fs: FakeFs
  hostKey: HostKeyInfo
  connects: number
  /** Secrets each connect received (to prove they reached only the connector). */
  secretsSeen: SshSecrets[]
  links: Array<SshLink & { drop(): void; closed: boolean }>
  /** Next connect hangs (timeout test). */
  hang?: boolean
  connector: SshConnector
}

export function fakeServer(fs = new FakeFs(), hostKey: HostKeyInfo = { keyType: 'ED25519', fingerprint: 'SHA256:fakeKeyOne' }): FakeServer {
  const server: FakeServer = {
    fs,
    hostKey,
    connects: 0,
    secretsSeen: [],
    links: [],
    connector: async (_target: SshTarget, secrets, verify) => {
      server.connects++
      if (server.hang) return new Promise<SshLink>(() => undefined)
      if (!verify(server.hostKey)) throw new Error('Host denied (verification failed)')
      server.secretsSeen.push(secrets)
      const listeners: Array<() => void> = []
      const raw = fs.sftp()
      const link = {
        closed: false,
        sftp: new Proxy(raw, {
          get(target, prop: keyof SftpLike) {
            const fn = target[prop]
            return async (...args: unknown[]) => {
              if (link.closed) throw Object.assign(new Error('Not connected'), { code: 'ECONNRESET' })
              return (fn as (...a: unknown[]) => Promise<unknown>)(...args)
            }
          }
        }) as SftpLike,
        close: () => {
          if (link.closed) return
          link.closed = true
          for (const l of listeners) l()
        },
        onClose: (l: () => void) => { listeners.push(l) },
        drop: () => { link.closed = true }
      }
      server.links.push(link)
      return link
    }
  }
  return server
}
