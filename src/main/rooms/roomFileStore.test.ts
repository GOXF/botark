import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoomFileStore, isRoomsPayload, writeRoomsFileAtomic } from './roomFileStore'

vi.mock('node:fs/promises', async (load) => {
  const fs = await load<typeof import('node:fs/promises')>()
  return { ...fs, rename: vi.fn(fs.rename) }
})

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'botark-rooms-'))
})
afterEach(() => {
  vi.mocked(rename).mockClear()
  rmSync(dir, { recursive: true, force: true })
})

const payload = (title: string) => JSON.stringify({ state: { rooms: [{ id: 'r1', title }] }, version: 0 })

describe('isRoomsPayload', () => {
  it('accepts the persist shape and rejects anything else', () => {
    expect(isRoomsPayload({ state: { rooms: [] }, version: 0 })).toBe(true)
    expect(isRoomsPayload({ state: { rooms: [] } })).toBe(true)
    expect(isRoomsPayload({ state: { rooms: {} }, version: 0 })).toBe(false)
    expect(isRoomsPayload({ state: { rooms: [] }, version: '0' })).toBe(false)
    expect(isRoomsPayload([])).toBe(false)
    expect(isRoomsPayload(null)).toBe(false)
  })
})

describe('room file store', () => {
  it('reports missing on first launch', () => {
    expect(createRoomFileStore({ dir }).loadSync()).toEqual({ status: 'missing' })
  })

  it('writes atomically: exact payload, private mode, no temp file left', async () => {
    const store = createRoomFileStore({ dir })
    await store.save(payload('A'))
    expect(readFileSync(store.path, 'utf8')).toBe(payload('A'))
    expect(readdirSync(dir)).toEqual(['rooms.json'])
    if (process.platform !== 'win32') expect(statSync(store.path).mode & 0o777).toBe(0o600)
    expect(createRoomFileStore({ dir }).loadSync()).toEqual({ status: 'ok', payload: payload('A'), source: 'main' })
  })

  it('keeps the previous save as .bak', async () => {
    const store = createRoomFileStore({ dir })
    await store.save(payload('A'))
    await store.save(payload('B'))
    expect(readFileSync(store.path, 'utf8')).toBe(payload('B'))
    expect(readFileSync(store.backupPath, 'utf8')).toBe(payload('A'))
    expect(readdirSync(dir).sort()).toEqual(['rooms.json', 'rooms.json.bak'])
  })

  it('falls back to .bak when the main file is corrupt, and keeps the corrupt copy', () => {
    const store = createRoomFileStore({ dir, now: () => 42 })
    writeFileSync(store.path, '{"state":{"rooms":[')
    writeFileSync(store.backupPath, payload('old'))
    expect(store.loadSync()).toEqual({ status: 'ok', payload: payload('old'), source: 'bak' })
    expect(readFileSync(`${store.path}.corrupt-42`, 'utf8')).toBe('{"state":{"rooms":[')
  })

  it('treats a wrong-shaped main file as corrupt', () => {
    const store = createRoomFileStore({ dir, now: () => 7 })
    writeFileSync(store.path, JSON.stringify({ rooms: [] }))
    writeFileSync(store.backupPath, payload('old'))
    expect(store.loadSync()).toMatchObject({ status: 'ok', source: 'bak' })
    expect(existsSync(`${store.path}.corrupt-7`)).toBe(true)
  })

  it('reads .bak when a crash hit between the two renames (main missing)', () => {
    const store = createRoomFileStore({ dir })
    writeFileSync(store.backupPath, payload('prev'))
    expect(store.loadSync()).toEqual({ status: 'ok', payload: payload('prev'), source: 'bak' })
  })

  it('reports missing with both corrupt files moved aside (never deleted)', () => {
    const store = createRoomFileStore({ dir, now: () => 1 })
    writeFileSync(store.path, 'garbage')
    writeFileSync(store.backupPath, '')
    const result = store.loadSync()
    expect(result.status).toBe('missing')
    expect(result.status === 'missing' && result.corrupt).toEqual([`${store.path}.corrupt-1`, `${store.backupPath}.corrupt-1`])
    expect(readdirSync(dir).sort()).toEqual(['rooms.json.bak.corrupt-1', 'rooms.json.corrupt-1'])
  })

  it('refuses to save over a file it cannot read', async () => {
    const store = createRoomFileStore({ dir })
    mkdirSync(store.path) // EISDIR stands in for a locked file
    expect(store.loadSync().status).toBe('error')
    await expect(store.save(payload('X'))).rejects.toThrow('先不覆盖')
    expect(statSync(store.path).isDirectory()).toBe(true)
    expect(existsSync(store.backupPath)).toBe(false)
  })

  it('rejects a payload that is not the rooms shape', async () => {
    const store = createRoomFileStore({ dir })
    await expect(store.save('{"state":{}}')).rejects.toThrow()
    await expect(store.save('not json')).rejects.toThrow()
    expect(existsSync(store.path)).toBe(false)
  })

  it('coalesces a burst into the newest payload and resolves every caller', async () => {
    const writes: string[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const store = createRoomFileStore({
      dir,
      write: async (_p, _b, text) => {
        writes.push(text)
        if (writes.length === 1) await gate
      }
    })
    const all = [store.save(payload('1')), store.save(payload('2')), store.save(payload('3')), store.save(payload('4'))]
    release()
    await Promise.all(all)
    expect(writes).toEqual([payload('1'), payload('4')])
  })

  it('a read right after a save sees the new payload before the write lands', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const store = createRoomFileStore({ dir, write: () => gate })
    const saving = store.save(payload('new'))
    expect(store.loadSync()).toEqual({ status: 'ok', payload: payload('new'), source: 'main' })
    release()
    await saving
  })

  it('flush waits for the write in progress', async () => {
    let done = false
    const store = createRoomFileStore({
      dir,
      write: async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
        done = true
      }
    })
    void store.save(payload('A'))
    await store.flush()
    expect(done).toBe(true)
  })

  it('a failed write rejects and leaves the previous save readable', async () => {
    const store = createRoomFileStore({ dir })
    await store.save(payload('good'))
    vi.mocked(rename)
      .mockImplementationOnce(async (from, to) => { await (await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')).rename(from, to) })
      .mockImplementationOnce(async () => { throw Object.assign(new Error('disk gone'), { code: 'EIO' }) })
    await expect(store.save(payload('bad'))).rejects.toThrow('disk gone')
    // main → .bak happened, tmp → main did not: no temp file, previous save still loads.
    expect(readdirSync(dir)).toEqual(['rooms.json.bak'])
    expect(createRoomFileStore({ dir }).loadSync()).toEqual({ status: 'ok', payload: payload('good'), source: 'bak' })
  })

  it('retries a transient rename lock', async () => {
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
    vi.mocked(rename).mockImplementationOnce(async () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }) })
    const path = join(dir, 'rooms.json')
    writeFileSync(path, payload('A'))
    await writeRoomsFileAtomic(path, `${path}.bak`, payload('B'), dir)
    expect(vi.mocked(rename).mock.calls.length).toBe(3)
    expect(readFileSync(path, 'utf8')).toBe(payload('B'))
    expect(await real.readFile(`${path}.bak`, 'utf8')).toBe(payload('A'))
  })

  it('clear drops pending saves and removes the file and backup', async () => {
    const store = createRoomFileStore({ dir })
    await store.save(payload('A'))
    await store.save(payload('B'))
    await store.clear()
    expect(readdirSync(dir)).toEqual([])
    expect(store.loadSync()).toEqual({ status: 'missing' })
  })
})
