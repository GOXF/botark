import { describe, expect, it, vi } from 'vitest'
import type { RoomsBridge, RoomsLoadResult } from '@shared/ipc'
import { createRoomFileBacking, selectRoomsBacking, type RoomsBacking } from './roomFileBacking'

const KEY = 'botark-collaboration-rooms'
const OLD = JSON.stringify({ state: { rooms: [{ id: 'r-old', title: 'Old' }] }, version: 0 })
const NEW = JSON.stringify({ state: { rooms: [{ id: 'r-new', title: 'New' }] }, version: 0 })

function fakeBridge(result: RoomsLoadResult) {
  return {
    load: vi.fn(() => result),
    save: vi.fn((_payload: string) => Promise.resolve()),
    clear: vi.fn(() => Promise.resolve()),
    onFlushRequest: vi.fn(() => () => undefined)
  } satisfies RoomsBridge
}

function legacyStore(initial?: string) {
  const map = new Map<string, string>(initial === undefined ? [] : [[KEY, initial]])
  return {
    map,
    getItem: vi.fn((k: string) => map.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => { map.set(k, v) }),
    removeItem: vi.fn((k: string) => { map.delete(k) })
  } satisfies RoomsBacking & { map: Map<string, string> }
}

const quiet = () => undefined

describe('room file backing', () => {
  it('reads the file and leaves localStorage alone', () => {
    const bridge = fakeBridge({ status: 'ok', payload: NEW, source: 'main' })
    const legacy = legacyStore(OLD)
    const backing = createRoomFileBacking(bridge, () => legacy, quiet)
    expect(backing.getItem(KEY)).toBe(NEW)
    expect(backing.lastLoad).toBe('file')
    expect(bridge.save).not.toHaveBeenCalled()
    expect(legacy.getItem).not.toHaveBeenCalled()
  })

  it('migrates localStorage into the file once and keeps localStorage as it was', () => {
    const bridge = fakeBridge({ status: 'missing' })
    const legacy = legacyStore(OLD)
    const backing = createRoomFileBacking(bridge, () => legacy, quiet)
    expect(backing.getItem(KEY)).toBe(OLD)
    expect(backing.lastLoad).toBe('migrated')
    expect(bridge.save).toHaveBeenCalledExactlyOnceWith(OLD)
    expect(legacy.map.get(KEY)).toBe(OLD)
    expect(legacy.setItem).not.toHaveBeenCalled()
    expect(legacy.removeItem).not.toHaveBeenCalled()
    // Later saves go to the file only.
    backing.setItem(KEY, NEW)
    expect(bridge.save).toHaveBeenLastCalledWith(NEW)
    expect(legacy.map.get(KEY)).toBe(OLD)
  })

  it('also migrates when the file and its backup were both corrupt', () => {
    const bridge = fakeBridge({ status: 'missing', corrupt: ['a', 'b'] })
    const backing = createRoomFileBacking(bridge, () => legacyStore(OLD), quiet)
    expect(backing.getItem(KEY)).toBe(OLD)
    expect(bridge.save).toHaveBeenCalledWith(OLD)
  })

  it('starts empty with nothing to migrate', () => {
    const bridge = fakeBridge({ status: 'missing' })
    const backing = createRoomFileBacking(bridge, () => legacyStore(), quiet)
    expect(backing.getItem(KEY)).toBeNull()
    expect(backing.lastLoad).toBe('empty')
    expect(bridge.save).not.toHaveBeenCalled()
  })

  it('loads the backup the main process fell back to', () => {
    const backing = createRoomFileBacking(fakeBridge({ status: 'ok', payload: OLD, source: 'bak' }), () => undefined, quiet)
    expect(backing.getItem(KEY)).toBe(OLD)
    expect(backing.lastLoad).toBe('bak')
  })

  it('an unreadable file pauses saving so it is never overwritten', () => {
    const bridge = fakeBridge({ status: 'error', message: 'EBUSY' })
    const backing = createRoomFileBacking(bridge, () => legacyStore(OLD), quiet)
    expect(backing.getItem(KEY)).toBe(OLD)
    expect(backing.blocked).toBe(true)
    backing.setItem(KEY, NEW)
    expect(bridge.save).not.toHaveBeenCalled()
  })

  it('a failed save is logged, not thrown', async () => {
    const bridge = fakeBridge({ status: 'ok', payload: NEW, source: 'main' })
    bridge.save.mockRejectedValueOnce(new Error('disk full'))
    const log = vi.fn()
    const backing = createRoomFileBacking(bridge, () => undefined, log)
    expect(() => backing.setItem(KEY, NEW)).not.toThrow()
    await Promise.resolve()
    await Promise.resolve()
    expect(log).toHaveBeenCalledWith('saving rooms failed', 'disk full')
  })

  it('clearing removes the file and the localStorage copy (no re-migration next launch)', () => {
    const bridge = fakeBridge({ status: 'ok', payload: NEW, source: 'main' })
    const legacy = legacyStore(OLD)
    const backing = createRoomFileBacking(bridge, () => legacy, quiet)
    backing.removeItem(KEY)
    expect(bridge.clear).toHaveBeenCalledOnce()
    expect(legacy.map.has(KEY)).toBe(false)
  })

  it('selects localStorage without the bridge and a stable file backing with it', () => {
    const legacy = legacyStore()
    expect(selectRoomsBacking(undefined, () => legacy)).toBe(legacy)
    const bridge = fakeBridge({ status: 'missing' })
    const first = selectRoomsBacking(bridge, () => legacy)
    expect(first).not.toBe(legacy)
    expect(selectRoomsBacking(bridge, () => legacy)).toBe(first)
  })
})
