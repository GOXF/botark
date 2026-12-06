/**
 * GOXF: 群聊存储的「后端」。Electron 下读写主进程文件（userData/rooms/rooms.json），
 * 浏览器预览和单测里没有这个桥，照旧用 localStorage。
 *
 * Migration: when the file does not exist yet and localStorage still holds
 * rooms from an older version, that value is loaded and written to the file.
 * localStorage is left exactly as it was (one version of rollback): from then
 * on it is no longer written, and the file is the only thing read.
 *
 * Pure apart from the injected bridge and legacy storage, so it is unit-tested
 * without Electron.
 */
import type { RoomsBridge } from '@shared/ipc'

export type RoomsBacking = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface RoomFileBacking extends RoomsBacking {
  /** What the last read did (for tests and diagnostics). */
  readonly lastLoad: 'file' | 'bak' | 'migrated' | 'empty' | 'unreadable' | undefined
  /** True when the file could not be read: saves are refused so it is not overwritten. */
  readonly blocked: boolean
}

type Log = (message: string, detail?: unknown) => void

const defaultLog: Log = (message, detail) => console.warn(`[rooms] ${message}`, detail ?? '')

export function createRoomFileBacking(
  bridge: RoomsBridge,
  legacy: () => RoomsBacking | undefined,
  log: Log = defaultLog
): RoomFileBacking {
  let lastLoad: RoomFileBacking['lastLoad']
  let blocked = false

  const legacyValue = (name: string): string | null => {
    try {
      return legacy()?.getItem(name) ?? null
    } catch {
      return null
    }
  }

  const save = (value: string, what: string): void => {
    void bridge.save(value).catch((error: unknown) => log(`${what} failed`, error instanceof Error ? error.message : error))
  }

  return {
    get lastLoad() {
      return lastLoad
    },
    get blocked() {
      return blocked
    },
    getItem(name) {
      const result = bridge.load()
      if (result.status === 'ok') {
        blocked = false
        lastLoad = result.source === 'bak' ? 'bak' : 'file'
        if (result.source === 'bak') log('rooms.json unreadable, loaded rooms.json.bak')
        return result.payload
      }
      if (result.status === 'error') {
        // Show what an older version left behind, but never write over the unreadable file.
        blocked = true
        lastLoad = 'unreadable'
        log('rooms file could not be read; saving is paused this session', result.message)
        return legacyValue(name)
      }
      blocked = false
      if (result.corrupt?.length) log('corrupt rooms files moved aside', result.corrupt)
      const old = legacyValue(name)
      if (old === null) {
        lastLoad = 'empty'
        return null
      }
      lastLoad = 'migrated'
      save(old, 'migrating rooms from localStorage')
      return old
    },
    setItem(_name, value) {
      if (blocked) return
      save(value, 'saving rooms')
    },
    removeItem(name) {
      // Clearing data must also drop the localStorage copy, or the next launch would migrate it back.
      try {
        legacy()?.removeItem(name)
      } catch (error) {
        log('removing legacy rooms failed', error instanceof Error ? error.message : error)
      }
      blocked = false
      void bridge.clear().catch((error: unknown) => log('clearing rooms file failed', error instanceof Error ? error.message : error))
    }
  }
}

let cached: { bridge: RoomsBridge; backing: RoomFileBacking } | undefined

/**
 * The backing the rooms store should use right now: the file store when the
 * preload bridge has it, else localStorage. Stable identity per bridge.
 */
export function selectRoomsBacking(bridge: RoomsBridge | undefined, legacy: () => RoomsBacking | undefined): RoomsBacking | undefined {
  if (!bridge) return legacy()
  if (cached?.bridge !== bridge) cached = { bridge, backing: createRoomFileBacking(bridge, legacy) }
  return cached.backing
}
