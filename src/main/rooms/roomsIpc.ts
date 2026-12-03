/**
 * GOXF: IPC for the rooms file store (userData/rooms/rooms.json). userData is
 * already the portable BotArkData folder when the app runs portable
 * (goxfPortable.ts moves it before anything reads it).
 */
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { app, BrowserWindow, ipcMain } from 'electron'
import { ROOMS_CHANNELS, type RoomsLoadResult } from '@shared/ipc'
import { createRoomFileStore, type RoomFileStore } from './roomFileStore'

let store: RoomFileStore | undefined

function roomStore(): RoomFileStore {
  store ??= createRoomFileStore({ dir: join(app.getPath('userData'), 'rooms') })
  return store
}

export function registerRoomsIpc(): void {
  ipcMain.on(ROOMS_CHANNELS.load, (event) => {
    let result: RoomsLoadResult
    try {
      result = roomStore().loadSync()
    } catch (error) {
      result = { status: 'error', message: error instanceof Error ? error.message : String(error) }
    }
    if (result.status === 'missing' && result.corrupt?.length) {
      console.warn('[rooms] unreadable rooms file moved aside:', result.corrupt.length)
    }
    event.returnValue = result
  })
  ipcMain.handle(ROOMS_CHANNELS.save, (_event, payload: unknown) => {
    if (typeof payload !== 'string') throw new Error('群聊数据格式不对，没有保存')
    return roomStore().save(payload)
  })
  ipcMain.handle(ROOMS_CHANNELS.clear, () => roomStore().clear())
}

/** Ask every renderer to send its debounced save, then wait for the writes. */
export async function flushRoomsBeforeQuit(timeoutMs = 1200): Promise<void> {
  if (!store) return
  const windows = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && !w.webContents.isDestroyed())
  await Promise.all(windows.map((win) => new Promise<void>((resolve) => {
    const requestId = randomUUID()
    const done = (_event: unknown, id: unknown) => {
      if (id !== requestId) return
      finish()
    }
    const timer = setTimeout(() => finish(), timeoutMs)
    function finish(): void {
      clearTimeout(timer)
      ipcMain.removeListener(ROOMS_CHANNELS.flushDone, done)
      resolve()
    }
    ipcMain.on(ROOMS_CHANNELS.flushDone, done)
    try {
      win.webContents.send(ROOMS_CHANNELS.flushRequest, requestId)
    } catch {
      finish()
    }
  })))
  await store.flush()
}
