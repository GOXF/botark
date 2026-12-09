import { describe, expect, it } from 'vitest'
import { HostKeyError, hostKeyFingerprint, hostKeyType, SshSession, withinRemote, type HostKeyInfo, type SshTarget } from './sshWorkspace'
import { FakeFs, fakeServer } from './sftpFake.testkit'

const target = (over: Partial<SshTarget> = {}): SshTarget => ({ host: '10.0.8.21', port: 22, username: 'botark-ro', root: '/srv/app', readOnly: true, ...over })

function tree() {
  return new FakeFs()
    .file('/srv/app/README.md', '# App\nhello\ntimeout: 20s\nbye\n')
    .file('/srv/app/config/app.yaml', 'name: app\ntimeout: 20s\nretries: 3\n')
    .file('/srv/app/node_modules/x/index.js', 'timeout')
    .file('/srv/app/blob.bin', Buffer.from([0x74, 0x69, 0x6d, 0x65, 0x00, 0x6f, 0x75, 0x74]))
    .file('/etc/passwd', 'root:x:0:0:timeout')
    .link('/srv/app/etc', '/etc')
    .link('/srv/app/passwd', '/etc/passwd')
    .link('/srv/app/docs', 'config')
}

function session(server: ReturnType<typeof fakeServer>, over: Partial<SshTarget> = {}, known?: HostKeyInfo | null, opts: { timeoutMs?: number; idleMs?: number } = {}) {
  return new SshSession(target(over), {
    connector: server.connector,
    secrets: async () => ({ password: 'hunter2-SECRET' }),
    knownHost: () => (known === null ? undefined : known ?? server.hostKey),
    idleMs: 0,
    ...opts
  })
}

describe('SSH workspace backend (in-memory SFTP)', () => {
  it('confines every path to the root, including ../ and symlinks resolved on the server', async () => {
    const server = fakeServer(tree())
    const s = session(server, { readOnly: false })
    for (const path of ['../../etc/passwd', '/etc/passwd', 'etc/passwd', 'etc', 'passwd', 'config/../../../etc/passwd']) {
      await expect(s.run('read', { path })).rejects.toThrow(/outside the selected workspace/)
      await expect(s.run('list', { path })).rejects.toThrow()
      await expect(s.run('write', { path, text: 'pwned' })).rejects.toThrow()
      await expect(s.run('grep', { path, query: 'root' })).rejects.toThrow()
    }
    expect(server.fs.text('/etc/passwd')).toBe('root:x:0:0:timeout')
    // A link that stays inside the root is fine.
    expect(await s.run('read', { path: 'docs/app.yaml' })).toContain('retries: 3')
    // grep never follows a link out of the root.
    expect(await s.run('grep', { path: '.', query: 'root:x' })).toBe('No matches')
  })

  it('lists, reads, searches names and greps contents with line numbers and context', async () => {
    const s = session(fakeServer(tree()))
    expect((await s.run('list', { path: '.' })).split('\n')).toEqual(expect.arrayContaining(['README.md', 'config/']))
    expect(await s.run('read', { path: 'README.md' })).toContain('hello')
    expect(await s.run('search', { path: '.', query: 'app' })).toContain('config/app.yaml')
    const grep = await s.run('grep', { path: '.', query: 'TIMEOUT' })
    expect(grep).toContain('README.md:3:timeout: 20s')
    expect(grep).toContain('README.md-2-hello')
    expect(grep).toContain('config/app.yaml:2:timeout: 20s')
    expect(grep).not.toContain('node_modules')
    expect(grep).not.toContain('blob.bin')
  })

  it('refuses write and patch when read-only, and writes atomically inside the root when writable', async () => {
    const server = fakeServer(tree())
    await expect(session(server).run('write', { path: 'new.txt', text: 'x' })).rejects.toThrow(/只读/)
    await expect(session(server).run('patch', { path: 'README.md', before: 'hello', after: 'hi' })).rejects.toThrow(/只读/)
    const rw = session(server, { readOnly: false })
    expect(await rw.run('write', { path: 'notes/../new.txt', text: 'fresh' })).toBe('Saved new.txt')
    expect(server.fs.text('/srv/app/new.txt')).toBe('fresh')
    await rw.run('patch', { path: 'README.md', before: 'hello', after: 'hi' })
    expect(server.fs.text('/srv/app/README.md')).toContain('hi\n')
    await expect(rw.run('patch', { path: 'README.md', before: 't', after: 'x' })).rejects.toThrow()
    await expect(rw.run('write', { path: 'passwd', text: 'x' })).rejects.toThrow(/regular file/)
    expect([...server.fs.nodes.keys()].some((p) => p.includes('.botark-'))).toBe(false)
  })

  it('asks for confirmation on an unknown host key and refuses a changed one before any file access', async () => {
    const server = fakeServer(tree())
    const unknown = session(server, {}, null)
    const first = await unknown.run('list', { path: '.' }).catch((e: unknown) => e)
    expect(first).toBeInstanceOf(HostKeyError)
    expect((first as HostKeyError).kind).toBe('unknown')
    expect((first as HostKeyError).presented.fingerprint).toBe('SHA256:fakeKeyOne')

    const changed = session(server, {}, { keyType: 'ED25519', fingerprint: 'SHA256:remembered' })
    const err = await changed.run('read', { path: 'README.md' }).catch((e: unknown) => e) as HostKeyError
    expect(err).toBeInstanceOf(HostKeyError)
    expect(err.kind).toBe('changed')
    expect(err.known?.fingerprint).toBe('SHA256:remembered')
    expect(err.message).toBe('服务器指纹变了，已拒绝连接')
    expect(server.fs.ops.filter((op) => op.startsWith('read') || op.startsWith('readdir'))).toEqual([])
    expect(server.secretsSeen).toEqual([])
  })

  it('reconnects once after a dropped link, times out after the limit and disconnects when idle', async () => {
    const server = fakeServer(tree())
    const s = session(server)
    await s.run('list', { path: '.' })
    server.links[0]!.drop()
    expect(await s.run('read', { path: 'README.md' })).toContain('hello')
    expect(server.connects).toBe(2)

    const slow = fakeServer(tree())
    slow.hang = true
    await expect(session(slow, {}, undefined, { timeoutMs: 40 }).run('list', { path: '.' })).rejects.toThrow(/超时/)

    const idle = fakeServer(tree())
    const lazy = session(idle, {}, undefined, { idleMs: 30 })
    await lazy.run('list', { path: '.' })
    expect(lazy.connected).toBe(true)
    await new Promise((r) => setTimeout(r, 80))
    expect(lazy.connected).toBe(false)
    await lazy.run('list', { path: '.' })
    expect(idle.connects).toBe(2)
  })

  it('never puts credentials in errors or labels', async () => {
    const server = fakeServer(tree())
    const s = session(server, {}, { keyType: 'RSA', fingerprint: 'SHA256:other' })
    const err = await s.run('list', { path: '.' }).catch((e: unknown) => e) as Error
    expect(String(err.message) + s.label).not.toMatch(/hunter2|botark-ro/)
    expect(s.label).toBe('SSH：10.0.8.21:/srv/app')
  })

  it('computes OpenSSH-style fingerprints and key types', () => {
    const name = Buffer.from('ssh-ed25519')
    const key = Buffer.concat([Buffer.from([0, 0, 0, name.length]), name, Buffer.alloc(36, 1)])
    expect(hostKeyType(key)).toBe('ED25519')
    expect(hostKeyFingerprint(key)).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/)
    expect(withinRemote('/srv/app', '/srv/app2')).toBe(false)
    expect(withinRemote('/srv/app', '/srv/app/x')).toBe(true)
    expect(withinRemote('/', '/etc')).toBe(true)
  })
})
