// GOXF fork: must stay the first import (moves userData next to a portable exe before anything reads it).
import './goxfPortable'
import { DISPLAY_LOCALE_CHANNEL } from '@shared/displayLocale'
import { getNativeDisplayLocale, setNativeDisplayLocale } from './nativeDisplayCopy'
import { registerSlackIpc, stopSlack } from './slack/slackIpc'
import { registerWorkspaceIpc, stopWorkspaces } from './mcp/hub'
import { registerWorkspacePortalIpc, stopWorkspacePortals } from './mcp/workspacePortal'
import { appendFileSync } from 'node:fs'
import { disposeCredentialBroker, registerCredentialVaultIpc } from './credentials/credentialIpc'
import { maybeStartDispatchConnectorFromEnv, registerDispatchMcpIpc, stopDispatchConnector } from './mcp/dispatchIpc'
import { registerPublicGatewayIpc } from './publicAddress/gatewayIpc'
import { stopSharedGateway } from './publicAddress/sharedGateway'
import { join } from 'node:path'
import { app, autoUpdater, BrowserWindow, ipcMain, Menu, type Rectangle } from 'electron'
import { SETTINGS_MENU_CHANNEL } from '@shared/settingsMenu'
import { createSettingsRequestQueue, settingsMenuTemplate } from './settingsMenu'
import { attachWebViewManager, registerWebViewIpc } from './webViewIpc'
import { attachNoticeOverlay } from './goxfNoticeOverlay'
import { attachMuseSessionManager, disposeAllMuseManagers, registerMuseIpc } from './muse/museIpc'
// GOXF fork: fork-aware updater (upstream + portable prompts) instead of electron-updater.
import { exitIfUpdating, registerUpdaterIpc, startAutoUpdater } from './goxfUpdater'
import { logLine, startPerfLog } from './goxfPerf'
import { startTrafficReport } from './muse-native/traffic'
import { registerDownloadIpc } from './goxfDownload'
import { registerOpenFileIpc } from './goxfOpenFile'
import { registerImageIpc } from './goxfImage'
import { registerCdpIpc } from './cdp/cdpElectron'
// GOXF: subscription proxies (registers the Mihomo pool runtime before applyAllStoredProxies).
import { registerProxySubsIpc, stopProxySubs } from './goxfProxySubs'
import { registerDefaultProxyIpc } from './goxfDefaultProxy'
import { flushSessionCookies, startSessionCookiePersistence } from './goxfSessionCookies'
import { registerGrokIpc } from './grok/grokIpc'
import { stopGrokAccountWatch } from './grok/grokWatchManager'
import { registerHarkIpc } from './hark/harkIpc'
import { cancelHarkWatch } from './hark/harkClient'
import { registerDotIpc } from './dot/dotIpc'
import { closeCelsiusWatcher } from './dot/dotClient'
import { registerHermesIpc } from './hermes/hermesIpc'
import { cancelAllHermesRuns } from './hermes/hermesClient'
import { registerAntigravityIpc } from './antigravity/antigravityIpc'
import { cancelAllAntigravityRuns } from './antigravity/antigravityClient'
import { registerCueIpc } from './cue/cueIpc'
import { findCueCallbackArg, handleCueDesktopCallbackUrl } from './cue/cueDesktopHandoff'
import { stopCueAccountWatch } from './cue/cueWatchManager'
import { registerGeminiIpc, disposeGeminiIpc } from './gemini/geminiIpc'
import { registerQwenIpc, disposeQwenIpc } from './qwen/qwenIpc'
import { registerDoubaoIpc, disposeDoubaoIpc } from './doubao/doubaoIpc'
import { registerGeminiWebIpc } from './gemini-web/geminiWebIpc'
import { cancelAllGeminiWebRuns } from './gemini-web/geminiWebClient'
import { registerDsBotIpc } from './dsbot/dsBotIpc'
import { registerExternalIpc, disposeExternalIpc } from './external/externalIpc'
import { registerOrcaIpc, cancelAllOrcaRuns } from './orca/orcaIpc'
import { cancelAllDsBotRuns } from './dsbot/dsBotClient'
import { autoStartMobileSyncServer, registerMobileSyncIpc, stopMobileSyncServer } from './mobileSync/mobileSyncIpc'
import { registerPeerSyncIpc, stopPeerSync } from './peersync/ipc'
import { registerTodayIpc } from './today/todayIpc'
import { registerTranscriptExportIpc } from './transcriptExportIpc'
import { clearNotificationBadge, registerNotificationsIpc } from './notifications/notificationsIpc'
import { notifyOutboxRendererUnavailable, registerOutboxIpc } from './outbox/outboxIpc'
import {
  notifySchedulesRendererUnavailable,
  registerSchedulesIpc,
  startSchedules,
  stopSchedules
} from './schedules/schedulesIpc'
import { todayCancelLogin } from './today/todayClient'
import { applyAllStoredProxies } from './muse/accountProxy'
import { closeAllLocalProxyBridges } from './localProxyBridge'
import { hardenVaultFilePermissions, registerVaultIpc } from './securityVault'
import { getAppWindowIcon } from './appIcon'
import { hasPopouts, registerPopoutIpc, restorePopouts } from './goxfPopout'
import { openInApp, registerInAppIpc } from './goxfInApp'
import { allowHarkLiveViewFrames } from './goxfLiveView'
import { hideToTray, registerTrayIpc, startTray } from './goxfTray'
import { flushRoomsBeforeQuit, registerRoomsIpc } from './rooms/roomsIpc'

try {
  app.commandLine?.appendSwitch?.('disable-blink-features', 'AutomationControlled')
} catch {
  /* ignore in test environments */
}

const isMac = process.platform === 'darwin'
let mainWindow: BrowserWindow | null = null
/** Renderers whose window already toggles DevTools on F12. */
const f12Handled = new WeakSet<Electron.WebContents>()
let quitting = false
let readyForDeepLinks = false
const pendingCueCallbacks: string[] = []
const settingsRequests = createSettingsRequestQueue(() => {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send(SETTINGS_MENU_CHANNEL.open)
})

function updateSettingsMenu(): void {
  Menu.setApplicationMenu(Menu.buildFromTemplate(settingsMenuTemplate(app.getName(), () => {
    if (quitting) return
    if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createMainWindow()
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    settingsRequests.request()
  }, getNativeDisplayLocale())))
}

function registerDisplayIpc(): void {
  ipcMain.on(DISPLAY_LOCALE_CHANNEL, (event, locale: unknown) => {
    const contents = mainWindow?.webContents
    if (!contents || !event.senderFrame || event.sender !== contents || event.senderFrame !== contents.mainFrame) return
    if (setNativeDisplayLocale(locale) && isMac) updateSettingsMenu()
  })
  if (isMac) {
    ipcMain.on(SETTINGS_MENU_CHANNEL.ready, (event) => {
      const contents = mainWindow?.webContents
      if (contents && event.senderFrame && event.sender === contents && event.senderFrame === contents.mainFrame) {
        settingsRequests.rendererReady()
      }
    })
    updateSettingsMenu()
  }
}

if (isMac) {
  autoUpdater.on('before-quit-for-update', () => {
    quitting = true
  })
}

function dispatchCueCallback(rawUrl: string): void {
  if (!readyForDeepLinks) {
    pendingCueCallbacks.push(rawUrl)
    return
  }
  void handleCueDesktopCallbackUrl(rawUrl).catch((err) =>
    console.error('[cue] desktop callback failed', err instanceof Error ? err.message : err)
  )
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  }
}

// macOS delivers `cuedev://oauth/desktop-callback?...` via `open-url` instead of `second-instance`.
app.on('open-url', (event, url) => {
  if (!url.toLowerCase().startsWith('cuedev://')) return
  event.preventDefault()
  dispatchCueCallback(url)
})

// Two instances share userData and race on every JSON store and on
// Chromium's profile; hand the second launch over to the first.
exitIfUpdating()
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  // Debug capture: create the file at once so the user can tell the variable reached this process.
  const museCapture = process.env['BOTARK_MUSE_CAPTURE']
  if (museCapture) {
    try {
      appendFileSync(museCapture, JSON.stringify({ capture: 'started', at: new Date().toISOString() }) + '\n')
    } catch {
      /* debug only */
    }
  }
  app.on('second-instance', (_event, argv) => {
    // Windows delivers `cuedev://oauth/desktop-callback?...` (Cue browser login) as an argv entry.
    const cueCallback = findCueCallbackArg(argv)
    if (cueCallback) {
      dispatchCueCallback(cueCallback)
    }
    if (!mainWindow || mainWindow.isDestroyed()) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    if (Array.isArray(argv) && argv.includes('--open-grok-login')) {
      void mainWindow.webContents
        .executeJavaScript("window.dispatchEvent(new CustomEvent('bothub:open-grok-login'))")
        .catch(() => undefined)
    }
  })
}

// A stray rejection or transient socket error in a timer/proxy/IPC handler
// should be logged cleanly instead of crashing the whole desktop workspace.
process.on('unhandledRejection', (reason) => {
  const text = reason instanceof Error ? `${reason.name}: ${reason.message}` : typeof reason
  console.error('[bothub] unhandled rejection:', text.slice(0, 300))
})
process.on('uncaughtException', (error) => {
  console.error('[bothub] uncaught exception:', `${error.name}: ${error.message}`.slice(0, 300))
})

function createMainWindow(): BrowserWindow {
  const windowIcon = getAppWindowIcon()
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 620,
    show: false,
    title: 'BotArk',
    backgroundColor: '#f7f7f8',
    autoHideMenuBar: true,
    ...(windowIcon ? { icon: windowIcon } : {}),
    ...(isMac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 18, y: 28 } } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // GOXF: the built-in PDF viewer renders previewed PDFs (blob: iframes).
      plugins: true,
      // GOXF: Hark's live browser view runs in a <webview> on the Hark account's partition (goxfLiveView.ts).
      webviewTag: true
    }
  })

  settingsRequests.rendererUnavailable()
  win.webContents.on('did-start-loading', () => {
    if (win.webContents.isLoadingMainFrame()) {
      settingsRequests.rendererUnavailable()
      notifySchedulesRendererUnavailable()
      notifyOutboxRendererUnavailable()
    }
  })

  // Embedded platform web sessions (hidden until the renderer attaches one).
  const views = attachWebViewManager(win)
  attachMuseSessionManager(win, views)
  // GOXF: update notices float above embedded pages instead of cutting them short.
  attachNoticeOverlay(win, loadRenderer)

  const showMainWindow = (): void => {
    if (win.isDestroyed()) return
    if (!win.isVisible()) win.show()
  }
  win.once('ready-to-show', showMainWindow)
  win.webContents.once('did-finish-load', showMainWindow)
  // GOXF: F12 toggles DevTools (Ctrl+Shift+I still works).
  f12Handled.add(win.webContents)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && !input.control && !input.alt && !input.meta && !input.shift) {
      event.preventDefault()
      win.webContents.toggleDevTools()
    }
  })
  setTimeout(showMainWindow, 1500)

  // macOS: the red button hides the window instead of destroying it. A
  // re-created window used to start a second Muse session manager while the
  // old one kept its timers and gateways running (one leak per reopen).
  win.on('close', (event) => {
    // GOXF: Windows/Linux close button hides to the tray unless the setting says quit.
    if (!isMac && !quitting && hideToTray(win, () => mainWindow)) {
      event.preventDefault()
      return
    }
    if (isMac && !quitting) {
      event.preventDefault()
      // Hiding a fullscreen window leaves an empty black Space behind.
      if (win.isFullScreen()) {
        win.once('leave-full-screen', () => win.hide())
        win.setFullScreen(false)
      } else {
        win.hide()
      }
    }
  })
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
    // GOXF: popped-out panes are mirrors of this window; quitting keeps them for the next launch.
    if (!isMac && !quitting && hasPopouts()) app.quit()
  })

  // GOXF: http(s) links from the chat open in a BotArk window (its menu moves them to the system browser).
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void openInApp({ url })
    return { action: 'deny' }
  })

  // The app is a single page: block navigations (e.g. a file dropped onto the
  // window) that would replace the UI. Reloads are not affected.
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  // Self-heal if Chromium's renderer process crashes or runs out of memory.
  win.webContents.on('render-process-gone', (_event, details) => {
    settingsRequests.rendererUnavailable()
    console.error('[bothub] renderer gone:', details.reason, 'exitCode=', details.exitCode)
    if (!quitting && !win.isDestroyed() && details.reason !== 'clean-exit') {
      setTimeout(() => {
        if (!quitting && !win.isDestroyed()) win.webContents.reload()
      }, 600)
    }
  })
  win.on('unresponsive', () => {
    console.warn('[bothub] main window became unresponsive')
  })

  const wantGrokLogin = process.argv.includes('--open-grok-login')
  loadRenderer(win, wantGrokLogin ? { openGrokLogin: '1' } : undefined)
  win.webContents.once('did-finish-load', restorePopouts)

  return win
}

function loadRenderer(win: Pick<BrowserWindow, 'loadURL' | 'loadFile'>, query?: Record<string, string>): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) {
    const search = query ? new URLSearchParams(query).toString() : ''
    void win.loadURL(search ? `${devUrl}${devUrl.includes('?') ? '&' : '?'}${search}` : devUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), query ? { query } : undefined)
  }
}

/** GOXF: one session pane in its own window (same renderer bundle, `?popout=<botId>`). */
function createPopoutWindow(query: Record<string, string>, bounds?: Rectangle): BrowserWindow {
  const windowIcon = getAppWindowIcon()
  const win = new BrowserWindow({
    width: 560,
    height: 780,
    ...bounds,
    minWidth: 380,
    minHeight: 420,
    title: 'BotArk',
    backgroundColor: '#f7f7f8',
    autoHideMenuBar: true,
    ...(windowIcon ? { icon: windowIcon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true
    }
  })
  f12Handled.add(win.webContents)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && !input.control && !input.alt && !input.meta && !input.shift) {
      event.preventDefault()
      win.webContents.toggleDevTools()
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void openInApp({ url })
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  loadRenderer(win, query)
  return win
}

let shutdownStarted = false
let shutdownFinished = false

app.on('before-quit', (event) => {
  quitting = true
  clearNotificationBadge()
  if (shutdownFinished) return
  event.preventDefault()
  if (shutdownStarted) return
  shutdownStarted = true
  stopSchedules()
  disposeCredentialBroker()
  stopGrokAccountWatch('*')
  closeCelsiusWatcher('*')
  cancelHarkWatch('*')
  cancelAllHermesRuns('*')
  cancelAllAntigravityRuns('*')
  disposeGeminiIpc()
  disposeExternalIpc()
  disposeQwenIpc()
  disposeDoubaoIpc()
  cancelAllGeminiWebRuns('*')
  cancelAllDsBotRuns('*')
  cancelAllOrcaRuns('*')
  stopCueAccountWatch('*')
  todayCancelLogin()
  disposeAllMuseManagers()
  const cleanup = Promise.allSettled([
    // GOXF: write session cookies (Hark login) before quitting.
    flushSessionCookies(),
    // GOXF: rooms file store — pull the renderer's debounced save, then finish writing.
    flushRoomsBeforeQuit(),
    stopSlack(),
    stopWorkspaces(),
    stopWorkspacePortals(),
    stopDispatchConnector({ awaitPending: true }),
    stopSharedGateway(),
    stopMobileSyncServer(),
    stopPeerSync(),
    closeAllLocalProxyBridges(),
    stopProxySubs() // GOXF: kill every Mihomo process
  ])
  const deadline = new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 2500)
    timer.unref?.()
  })
  void Promise.race([cleanup, deadline]).finally(() => {
    shutdownFinished = true
    app.quit()
  })
})

// GOXF 2026-11-26: F12 also inspects embedded pages (a platform's web session, Hark's live view, sign-in windows):
// focus sits in their own web contents, which the main window's F12 handler never sees. Opens detached.
app.on('web-contents-created', (_event, contents) => {
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F12' || input.control || input.alt || input.meta || input.shift) return
    // The app windows' own handler covers their renderer.
    if (f12Handled.has(contents)) return
    event.preventDefault()
    if (contents.isDevToolsOpened()) contents.closeDevTools()
    else contents.openDevTools({ mode: 'detach' })
  })
})

app.whenReady().then(async () => {
  allowHarkLiveViewFrames()
  if (!gotLock) return
  hardenVaultFilePermissions()
  // Finish restoring the Chromium partitions before starting account clients.
  await applyAllStoredProxies()
  // GOXF: put back session cookies Electron dropped at the last quit, before any page loads.
  await startSessionCookiePersistence().catch(() => undefined)
  registerRoomsIpc() // GOXF: before any window loads (the renderer reads rooms synchronously)
  registerWebViewIpc()
  registerMuseIpc()
  registerUpdaterIpc()
  registerDownloadIpc()
  registerOpenFileIpc()
  registerImageIpc()
  registerCdpIpc() // GOXF GX-021 网页补充取数（默认关）
  registerGrokIpc()
  registerHarkIpc()
  registerDotIpc()
  registerHermesIpc()
  registerAntigravityIpc()
  registerCueIpc()
  registerGeminiIpc(() => mainWindow)
  registerQwenIpc(() => mainWindow)
  registerDoubaoIpc(() => mainWindow)
  registerGeminiWebIpc()
  registerDsBotIpc()
  registerExternalIpc(() => mainWindow) // GOXF 外部成员
  registerOrcaIpc(() => mainWindow)
  registerTodayIpc(() => mainWindow)
  registerTranscriptExportIpc(() => mainWindow)
  registerMobileSyncIpc()
  registerPeerSyncIpc()
  void autoStartMobileSyncServer()
  registerVaultIpc()
  registerWorkspaceIpc(() => mainWindow)
  registerWorkspacePortalIpc(() => mainWindow)
  registerDispatchMcpIpc(() => mainWindow)
  registerPublicGatewayIpc(() => mainWindow)
  registerCredentialVaultIpc(() => mainWindow)
  void maybeStartDispatchConnectorFromEnv()
  registerSlackIpc(() => mainWindow)
  registerPopoutIpc(() => mainWindow, createPopoutWindow)
  registerInAppIpc()
  registerTrayIpc()
  registerProxySubsIpc() // GOXF
  registerDefaultProxyIpc() // GOXF: 软件默认代理
  registerDisplayIpc()
  if (process.platform === 'win32') {
    try {
      app.setAppUserModelId('com.qybaihe.botark')
    } catch {
      /* older Windows / dev builds continue without an explicit AppUserModelID */
    }
  }
  registerNotificationsIpc(() => mainWindow)
  registerSchedulesIpc(() => mainWindow)
  registerOutboxIpc(() => mainWindow)
  startSchedules()
  mainWindow = createMainWindow()
  startTray(() => mainWindow)
  startPerfLog(mainWindow)
  startTrafficReport(logLine)
  readyForDeepLinks = true
  const initialCueCallback = findCueCallbackArg(process.argv)
  if (initialCueCallback) pendingCueCallbacks.push(initialCueCallback)
  while (pendingCueCallbacks.length > 0) {
    const nextUrl = pendingCueCallbacks.shift()
    if (nextUrl) dispatchCueCallback(nextUrl)
  }
  startAutoUpdater()

  app.on('activate', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show()
    else mainWindow = createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (!isMac) app.quit()
})
