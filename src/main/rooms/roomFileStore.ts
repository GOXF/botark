/**
 * GOXF: 群聊（rooms）的主进程文件存储。
 *
 * The file holds exactly what localStorage held under
 * `botark-collaboration-rooms` (`{"state":{"rooms":[...]},"version":0}`), so
 * the data shape and its version field stay as they were.
 *
 * - Writes are atomic: temp file → fsync → rename. Before the rename the
 *   current file becomes `rooms.json.bak`, so a crash between the two renames
 *   still leaves the previous save readable.
 * - Reads fall back to `.bak` when the main file is missing or does not parse.
 *   A file that does not parse is moved aside (`.corrupt-<time>`), never deleted.
 * - A file that exists but cannot be read right now (locked, permissions)
 *   blocks saving until a later read succeeds: writing then would replace the
 *   user's rooms with whatever the renderer happens to hold.
 * - Saves are coalesced: only the newest payload is written, one write at a time.
 */
import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, openSync, readFileSync, renameSync } from 'node:fs'
import { mkdir, open, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { RoomsLoadResult } from '@shared/ipc'

export const ROOMS_FILE_NAME = 'rooms.json'

export interface RoomFileStore {
  readonly path: string
  readonly backupPath: string
  loadSync(): RoomsLoadResult
  /** Resolves once this payload (or a newer one) is on disk. */
  save(payload: string): Promise<void>
  /** Drops pending saves and removes the file and its backup. */
  clear(): Promise<void>
  /** Resolves when nothing is pending or being written. */
  flush(): Promise<void>
}

/** Same check the renderer's merge relies on: an object whose `state.rooms` is a list. */
export function isRoomsPayload(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const { state, version } = raw as { state?: unknown; version?: unknown }
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false
  if (version !== undefined && typeof version !== 'number') return false
  return Array.isArray((state as { rooms?: unknown }).rooms)
}

function parsePayload(text: string): boolean {
  try {
    return isRoomsPayload(JSON.parse(text))
  } catch {
    return false
  }
}

function isTransient(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
}

async function renameRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      if (attempt >= 4 || !isTransient(error)) throw error
      await delay(50 * (attempt + 1))
    }
  }
}

function fsyncDir(dir: string): void {
  if (process.platform === 'win32') return
  try {
    const fd = openSync(dir, 'r')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
  } catch {
    /* best effort: some file systems refuse directory fsync */
  }
}

type FileRead =
  | { kind: 'ok'; text: string }
  | { kind: 'missing' }
  | { kind: 'corrupt'; movedTo?: string }
  | { kind: 'error'; message: string }

function readOne(path: string, now: () => number): FileRead {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'missing' }
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) }
  }
  if (parsePayload(text)) return { kind: 'ok', text }
  const movedTo = `${path}.corrupt-${now()}`
  try {
    renameSync(path, movedTo)
    return { kind: 'corrupt', movedTo }
  } catch {
    return { kind: 'corrupt' }
  }
}

/**
 * Atomic replace: write `<path>.<uuid>.tmp`, fsync it, move the current file to
 * `.bak`, rename the temp file into place, fsync the directory.
 */
export async function writeRoomsFileAtomic(path: string, backupPath: string, text: string, dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
  const tmp = `${path}.${randomUUID()}.tmp`
  try {
    const handle = await open(tmp, 'wx', 0o600)
    try {
      await handle.writeFile(text, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    try {
      await renameRetry(path, backupPath)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    await renameRetry(tmp, path)
    fsyncDir(dir)
  } catch (error) {
    await unlink(tmp).catch(() => undefined)
    throw error
  }
}

export interface RoomFileStoreOptions {
  dir: string
  now?: () => number
  /** Replaceable for tests (failure injection). */
  write?: (path: string, backupPath: string, text: string, dir: string) => Promise<void>
}

export function createRoomFileStore({ dir, now = Date.now, write = writeRoomsFileAtomic }: RoomFileStoreOptions): RoomFileStore {
  const path = join(dir, ROOMS_FILE_NAME)
  const backupPath = `${path}.bak`
  /** Set when a file exists but could not be read: saving would overwrite it. */
  let blocked: string | undefined
  let pending: { text: string; waiters: Array<{ resolve: () => void; reject: (e: unknown) => void }> } | undefined
  let running: Promise<void> | undefined
  /** Newest payload accepted this session: a read right after a save must see it, not the older file. */
  let latest: string | undefined

  const drain = async (): Promise<void> => {
    while (pending) {
      const job = pending
      pending = undefined
      try {
        await write(path, backupPath, job.text, dir)
        job.waiters.forEach((w) => w.resolve())
      } catch (error) {
        job.waiters.forEach((w) => w.reject(error))
      }
    }
  }

  const kick = (): void => {
    if (running) return
    running = drain().finally(() => {
      running = undefined
      if (pending) kick()
    })
  }

  return {
    path,
    backupPath,
    loadSync() {
      if (latest !== undefined) return { status: 'ok', payload: latest, source: 'main' }
      const corrupt: string[] = []
      const main = readOne(path, now)
      if (main.kind === 'ok') {
        blocked = undefined
        return { status: 'ok', payload: main.text, source: 'main' }
      }
      if (main.kind === 'error') {
        blocked = main.message
        return { status: 'error', message: main.message }
      }
      if (main.kind === 'corrupt') corrupt.push(main.movedTo ?? path)
      const bak = readOne(backupPath, now)
      if (bak.kind === 'ok') {
        blocked = undefined
        return { status: 'ok', payload: bak.text, source: 'bak' }
      }
      if (bak.kind === 'error') {
        blocked = bak.message
        return { status: 'error', message: bak.message }
      }
      if (bak.kind === 'corrupt') corrupt.push(bak.movedTo ?? backupPath)
      blocked = undefined
      return corrupt.length ? { status: 'missing', corrupt } : { status: 'missing' }
    },
    save(payload) {
      if (blocked) return Promise.reject(new Error(`群聊文件暂时读不了，先不覆盖：${blocked}`))
      if (typeof payload !== 'string' || !parsePayload(payload)) {
        return Promise.reject(new Error('群聊数据格式不对，没有保存'))
      }
      return new Promise<void>((resolve, reject) => {
        latest = payload
        const waiters = pending?.waiters ?? []
        waiters.push({ resolve, reject })
        pending = { text: payload, waiters }
        kick()
      })
    },
    async clear() {
      latest = undefined
      const dropped = pending
      pending = undefined
      dropped?.waiters.forEach((w) => w.resolve())
      await running?.catch(() => undefined)
      await Promise.all([unlink(path), unlink(backupPath)].map((p) => p.catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
      })))
      blocked = undefined
    },
    async flush() {
      while (running) await running.catch(() => undefined)
    }
  }
}
