import { join } from 'node:path'
import { app, dialog, ipcMain, type BrowserWindow } from 'electron'
import { EXTERNAL_CHANNELS, type ExternalBridge, type ExternalChatRequest } from '@shared/externalAgents'
import { readJsonFile, writeJsonAtomicAsync } from '../jsonFile'
import { resolveWorkspaceRootFor } from '../mcp/hub'
import { loadAccountProxyUrl } from '../muse/accountProxy'
import { proxyFetch } from '../proxyTransport'
import { deleteVaultSecret, getVaultSecret, listVaultKeys, setVaultSecret } from '../securityVault'
import { encodeIpcError } from './externalErrors'
import { ExternalHistory, type HistorySnapshot } from './externalHistory'
import { createExternalService, type ExternalService } from './externalService'

const HISTORY_FILE = 'external-sessions.json'
let service: ExternalService | undefined

function createHistory(): ExternalHistory {
  const path = join(app.getPath('userData'), HISTORY_FILE)
  const snapshot = readJsonFile<HistorySnapshot>(path, {}, (raw) => Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw))
  let pending: Promise<void> = Promise.resolve()
  return new ExternalHistory(snapshot, (next) => {
    pending = pending.then(() => writeJsonAtomicAsync(path, next)).catch(() => undefined)
  })
}

export function registerExternalIpc(getWindow: () => BrowserWindow | null): void {
  const svc = createExternalService({
    vault: { get: getVaultSecret, set: setVaultSecret, delete: deleteVaultSecret, list: listVaultKeys },
    history: createHistory(),
    fetchFor: async (accountId) => {
      const proxy = await loadAccountProxyUrl(accountId).catch(() => undefined)
      return (url, init) => proxyFetch(proxy, url, init)
    },
    workspaceDir: async (scope) => (scope ? resolveWorkspaceRootFor(scope) : undefined),
    emit: (event) => {
      const contents = getWindow()?.webContents
      if (contents && !contents.isDestroyed()) contents.send(EXTERNAL_CHANNELS.event, event)
    }
  })
  service = svc
  const methods = {
    listAccounts: svc.listAccounts,
    config: svc.config,
    configure: svc.configure,
    confirmCommand: svc.confirmCommand,
    remove: svc.remove,
    cancel: svc.cancel,
    pickDirectory: async () => {
      const win = getWindow()
      if (!win) return undefined
      const pick = await dialog.showOpenDialog(win, { title: '选择本地命令的工作目录', properties: ['openDirectory'] })
      return pick.canceled ? undefined : pick.filePaths[0]
    },
    chat: (req: ExternalChatRequest) => {
      const contents = getWindow()?.webContents
      const stop = () => void svc.cancel(req.accountId, req.requestId)
      contents?.once('destroyed', stop)
      return svc.chat(req).finally(() => contents?.removeListener('destroyed', stop))
    }
  } satisfies { [K in Exclude<keyof ExternalBridge, 'onEvent'>]-?:
    (...args: Parameters<NonNullable<ExternalBridge[K]>>) => ReturnType<NonNullable<ExternalBridge[K]>> | Awaited<ReturnType<NonNullable<ExternalBridge[K]>>> }
  for (const name of Object.keys(methods) as (keyof typeof methods)[]) {
    ipcMain.handle(EXTERNAL_CHANNELS[name], async (event, ...args) => {
      const sender = getWindow()?.webContents
      if (!sender || event.sender !== sender || event.senderFrame !== sender.mainFrame) throw new Error('Desktop window required')
      try {
        return await Reflect.apply(methods[name] as (...a: unknown[]) => unknown, undefined, args)
      } catch (error) {
        throw encodeIpcError(error)
      }
    })
  }
}

export function disposeExternalIpc(): void {
  service?.cancelAll()
  service = undefined
  for (const [name, channel] of Object.entries(EXTERNAL_CHANNELS)) if (name !== 'event') ipcMain.removeHandler(channel)
}
