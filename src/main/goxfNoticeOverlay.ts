import { join } from 'node:path'
import { ipcMain, WebContentsView, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron'
import { GOXF_NOTICE_CHANNELS, NOTICE_OVERLAY_PAD, NOTICE_OVERLAY_WIDTH } from '@shared/goxfNotice'

/**
 * GOXF fork: a transparent view that only paints the update notices, kept above every other
 * child view of the main window. Native web views paint over DOM, so a DOM notice would either
 * be hidden or force the page to shrink; this layer floats over the page instead.
 */

type Loader = (target: Pick<BrowserWindow, 'loadURL' | 'loadFile'>, query: Record<string, string>) => void

const overlays = new Map<BrowserWindow, { view: WebContentsView; height: number }>()
let ipcReady = false

export function noticeBounds(content: { width: number; height: number }, stackHeight: number) {
  const width = Math.min(NOTICE_OVERLAY_WIDTH, content.width)
  // Never 0: a zero-size view may stop laying out and the stack could never report its height.
  const height = stackHeight > 0 ? Math.min(stackHeight + NOTICE_OVERLAY_PAD, content.height) : 1
  return { x: content.width - width, y: content.height - height, width, height }
}

/**
 * The overlay views' own renderers. They are child views, not windows, so a broadcast that walks
 * BrowserWindow.getAllWindows() misses them; anything the update cards listen to must go here too.
 */
export function noticeOverlayContents(): WebContents[] {
  const out: WebContents[] = []
  for (const { view } of overlays.values()) if (!view.webContents.isDestroyed()) out.push(view.webContents)
  return out
}

function layout(win: BrowserWindow): void {
  const entry = overlays.get(win)
  if (!entry || win.isDestroyed()) return
  const [width, height] = win.getContentSize()
  const bounds = noticeBounds({ width, height }, entry.height)
  entry.view.setBounds(bounds)
}

/** Put the overlay back on top; call after adding any other child view. */
export function raiseNoticeOverlay(win: BrowserWindow): void {
  const entry = overlays.get(win)
  if (entry && !win.isDestroyed()) win.contentView.addChildView(entry.view)
}

function setupIpc(): void {
  if (ipcReady) return
  ipcReady = true
  ipcMain.on(GOXF_NOTICE_CHANNELS.size, (event: IpcMainEvent, raw: unknown) => {
    for (const [win, entry] of overlays) {
      if (entry.view.webContents.id !== event.sender.id) continue
      entry.height = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : 0
      layout(win)
    }
  })
  ipcMain.on(GOXF_NOTICE_CHANNELS.busy, (event: IpcMainEvent, busy: unknown) => {
    for (const [win, entry] of overlays) {
      if (win.isDestroyed() || win.webContents.id !== event.sender.id) continue
      if (!entry.view.webContents.isDestroyed()) entry.view.webContents.send(GOXF_NOTICE_CHANNELS.busy, busy === true)
    }
  })
}

export function attachNoticeOverlay(win: BrowserWindow, load: Loader): void {
  setupIpc()
  const view = new WebContentsView({
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  })
  view.setBackgroundColor('#00000000')
  overlays.set(win, { view, height: 0 })
  win.contentView.addChildView(view)
  layout(win)
  win.on('resize', () => layout(win))
  win.once('closed', () => {
    overlays.delete(win)
    if (!view.webContents.isDestroyed()) view.webContents.close()
  })
  load(view.webContents, { noticeOverlay: '1' })
}
