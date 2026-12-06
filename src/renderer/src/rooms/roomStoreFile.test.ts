/**
 * The real rooms store wired to a fake preload bridge: hydration from the file,
 * one-time migration from localStorage, debounced saves, and the before-quit flush.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RoomsLoadResult } from '@shared/ipc'

const KEY = 'botark-collaboration-rooms'
const OLD = JSON.stringify({ state: { rooms: [{ id: 'r-old', title: 'Old room', members: [], messages: [], mode: 'manual', limit: 4, brief: '' }] }, version: 0 })
const FILE = JSON.stringify({ state: { rooms: [{ id: 'r-file', title: 'File room', members: [], messages: [], mode: 'auto', limit: 6, brief: '' }] }, version: 0 })

vi.setConfig({ testTimeout: 30_000 }) // first import of the rooms store is slow on a loaded runner

let flushListener: (() => void) | undefined
let bridge: {
  load: ReturnType<typeof vi.fn<() => RoomsLoadResult>>
  save: ReturnType<typeof vi.fn<(payload: string) => Promise<void>>>
  clear: ReturnType<typeof vi.fn<() => Promise<void>>>
  onFlushRequest: (listener: () => void) => () => void
}
let legacy: Map<string, string>

async function boot(load: RoomsLoadResult, legacyValue?: string) {
  vi.resetModules()
  legacy = new Map(legacyValue === undefined ? [] : [[KEY, legacyValue]])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => legacy.get(k) ?? null,
    setItem: (k: string, v: string) => { legacy.set(k, v) },
    removeItem: (k: string) => { legacy.delete(k) }
  })
  bridge = {
    load: vi.fn(() => load),
    save: vi.fn(() => Promise.resolve()),
    clear: vi.fn(() => Promise.resolve()),
    onFlushRequest: (listener) => {
      flushListener = listener
      return () => undefined
    }
  }
  vi.stubGlobal('window', { electron: { rooms: bridge, platform: 'linux' }, addEventListener: () => undefined })
  return import('./roomStore')
}

beforeEach(() => {
  vi.useFakeTimers()
  flushListener = undefined
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('hydrates synchronously from the file and ignores localStorage', async () => {
  const { useRooms } = await boot({ status: 'ok', payload: FILE, source: 'main' }, OLD)
  expect(useRooms.getState().rooms.map((r) => r.id)).toEqual(['r-file'])
  expect(bridge.save).not.toHaveBeenCalled()
})

it('migrates rooms from localStorage on first launch and leaves localStorage untouched', async () => {
  const { useRooms, renameRoom, flushRoomPersistence } = await boot({ status: 'missing' }, OLD)
  expect(useRooms.getState().rooms.map((r) => r.title)).toEqual(['Old room'])
  expect(bridge.save).toHaveBeenCalledExactlyOnceWith(OLD)
  renameRoom('r-old', 'Renamed')
  flushRoomPersistence()
  const last = JSON.parse(bridge.save.mock.calls.at(-1)![0]) as { state: { rooms: Array<{ title: string }> }; version: number }
  expect(last.state.rooms[0]!.title).toBe('Renamed')
  expect(last.version).toBe(0)
  expect(legacy.get(KEY)).toBe(OLD)
})

it('debounces saves and the main process flush request writes them at once', async () => {
  const { renameRoom } = await boot({ status: 'ok', payload: FILE, source: 'main' })
  renameRoom('r-file', 'A')
  renameRoom('r-file', 'B')
  expect(bridge.save).not.toHaveBeenCalled()
  expect(flushListener).toBeTypeOf('function')
  flushListener!()
  expect(bridge.save).toHaveBeenCalledOnce()
  expect(bridge.save.mock.calls[0]![0]).toContain('"title":"B"')
  vi.advanceTimersByTime(400)
  expect(bridge.save).toHaveBeenCalledOnce()
})

it('does not save while the file is unreadable', async () => {
  const { renameRoom, flushRoomPersistence } = await boot({ status: 'error', message: 'locked' }, OLD)
  renameRoom('r-old', 'Changed')
  flushRoomPersistence()
  expect(bridge.save).not.toHaveBeenCalled()
})

it('clearing rooms clears the file and the old localStorage copy', async () => {
  const { clearRoomPersistence } = await boot({ status: 'ok', payload: FILE, source: 'main' }, OLD)
  clearRoomPersistence()
  expect(bridge.clear).toHaveBeenCalledOnce()
  expect(legacy.has(KEY)).toBe(false)
})
