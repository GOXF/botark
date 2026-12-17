import { copyFileSync, chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import {
  EXTERNAL_LINKS,
  PUBLIC_GATEWAY_CHANNEL,
  headerClientConfig,
  type PublicGatewayRequest,
  type PublicGatewayStateView
} from '@shared/publicGateway'
import type { PublicAddressTestResult } from '@shared/publicAddress'
import { nativeDisplayCopy } from '../nativeDisplayCopy'
import {
  dispatchConnectorSummary,
  dispatchSessionTokenForCopy,
  rotateDispatchPathKey,
  startDispatchConnector,
  stopDispatchConnector
} from '../mcp/dispatchIpc'
import { closeGatewayPortals, gatewayPortalCount } from '../mcp/workspacePortal'
import { currentMobileSyncMcp } from '../mobileSync/mobileSyncIpc'
import {
  controlPublishView,
  resetControlPublishRetry,
  rotateControlPathKey,
  syncControlPublish
} from '../mobileSync/mcp/mcpPublish'
import { currentUsage, sharedGateway, testPublicAddress } from './sharedGateway'
import { publicAddressView, setNgrokAuthtoken, setPublicAddress, setPublishSetting, getPublishSettings } from './store'
import { ngrokBinary } from './tunnels'

/**
 * GOXF #122 二期：设置 →「对外发布」的主进程端。只收主窗口主框架的请求。
 * 明文令牌（ngrok authtoken、Bearer、MCP 控制口令）不回给渲染进程；路径密钥只在地址里出现。
 */

let registered = false

async function stateView(extra: { test?: PublicAddressTestResult; error?: string; notice?: string } = {}): Promise<PublicGatewayStateView> {
  const gw = sharedGateway()
  const dispatch = await dispatchConnectorSummary()
  const control = await controlPublishView()
  const bin = ngrokBinary()
  return {
    address: await publicAddressView(),
    gateway: {
      running: gw.isRunning,
      ...(gw.publicBase ? { publicBase: gw.publicBase } : {}),
      ...(gw.mode ? { mode: gw.mode } : {}),
      mounts: gw.prefixes.map((p) => (p.startsWith('/portal/') ? '/portal' : p))
    },
    ...(bin ? { ngrokBinary: bin } : {}),
    usage: currentUsage(),
    entries: {
      dispatch: {
        running: dispatch.running,
        allowedCount: dispatch.allowedCount,
        ...(dispatch.mcpUrl ? { url: dispatch.mcpUrl } : {}),
        ...(dispatch.bearerUrl ? { bearerUrl: dispatch.bearerUrl } : {}),
        ...(dispatch.expiresAt ? { expiresAt: dispatch.expiresAt } : {})
      },
      control,
      portal: { published: getPublishSettings().portal, open: gatewayPortalCount() }
    },
    ...extra
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function pickNgrokBinary(win: BrowserWindow): Promise<string | undefined> {
  const exe = process.platform === 'win32'
  const result = await dialog.showOpenDialog(win, {
    title: nativeDisplayCopy('选择 ngrok 程序', 'Choose the ngrok program'),
    properties: ['openFile'],
    ...(exe ? { filters: [{ name: 'ngrok', extensions: ['exe'] }] } : {})
  })
  const picked = result.canceled ? undefined : result.filePaths[0]
  if (!picked) return undefined
  if (!/^ngrok(\.exe)?$/i.test(picked.split(/[\\/]/).pop() ?? '')) {
    throw new Error(nativeDisplayCopy('请选择名为 ngrok 的程序文件。', 'Pick the file named ngrok.'))
  }
  const dir = join(app.getPath('userData'), 'bin')
  mkdirSync(dir, { recursive: true })
  const target = join(dir, exe ? 'ngrok.exe' : 'ngrok')
  copyFileSync(picked, target)
  if (!exe) chmodSync(target, 0o755)
  return target
}

export function registerPublicGatewayIpc(owner: () => BrowserWindow | null): void {
  if (registered) return
  registered = true
  ipcMain.handle(PUBLIC_GATEWAY_CHANNEL, async (event, request: PublicGatewayRequest): Promise<PublicGatewayStateView> => {
    const win = owner()
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) {
      throw new Error('Desktop window required')
    }
    switch (request.op) {
      case 'getState':
        return stateView()
      case 'setAddress': {
        try {
          setPublicAddress(request.address)
        } catch (error) {
          return stateView({ error: errorText(error) })
        }
        if (sharedGateway().isRunning) {
          await sharedGateway().stop(true)
          resetControlPublishRetry()
          await syncControlPublish()
          return stateView({
            notice: nativeDisplayCopy('方式已更改，已开启的入口已停下；MCP 控制会自动用新地址重连。', 'Changed. Open entries stopped; MCP control reconnects on the new address.')
          })
        }
        return stateView()
      }
      case 'setNgrokAuthtoken': {
        try {
          await setNgrokAuthtoken(request.token)
        } catch (error) {
          return stateView({ error: errorText(error) })
        }
        return stateView()
      }
      case 'test':
        return stateView({ test: await testPublicAddress() })
      case 'setPublish': {
        const on = Boolean(request.on)
        if (request.entry === 'dispatch') {
          if (!on) {
            await stopDispatchConnector()
            return stateView()
          }
          const result = await startDispatchConnector(win)
          return stateView(result.runtime.error ? { error: result.runtime.error } : {})
        }
        if (request.entry === 'control') {
          setPublishSetting('control', on)
          resetControlPublishRetry()
          await syncControlPublish(currentMobileSyncMcp())
          const view = await stateView()
          if (on && !view.entries.control.available) {
            return { ...view, notice: nativeDisplayCopy('已打开。MCP 控制在「手机同步」开着时才会上线。', 'On. MCP control goes online while Mobile Sync is running.') }
          }
          return view
        }
        setPublishSetting('portal', on)
        if (!on) await closeGatewayPortals()
        return stateView()
      }
      case 'rotatePathKey': {
        if (request.entry === 'dispatch') await rotateDispatchPathKey()
        else await rotateControlPathKey()
        return stateView({ notice: nativeDisplayCopy('已换新密钥，旧地址立即失效。', 'New key issued; the old address stopped working.') })
      }
      case 'copyHeaderConfig': {
        const view = await stateView()
        const dispatch = view.entries.dispatch
        const control = view.entries.control
        const mcp = currentMobileSyncMcp()
        const text = headerClientConfig({
          ...(dispatch.bearerUrl ? { dispatchUrl: dispatch.bearerUrl, dispatchToken: dispatchSessionTokenForCopy() } : {}),
          ...(control.bearerUrl && mcp ? { controlUrl: control.bearerUrl, controlToken: mcp.control.revealToken() } : {})
        })
        if (!dispatch.bearerUrl && !control.bearerUrl) {
          return { ...view, error: nativeDisplayCopy('还没有已上线的入口。', 'No entry is online yet.') }
        }
        clipboard.writeText(text)
        return { ...view, notice: nativeDisplayCopy('配置已复制，含令牌，别外传。', 'Config copied. It contains tokens; keep it private.') }
      }
      case 'openExternal': {
        const url = EXTERNAL_LINKS[request.link]
        if (url) await shell.openExternal(url)
        return stateView()
      }
      case 'pickNgrokBinary': {
        try {
          const path = await pickNgrokBinary(win)
          return stateView(path ? { notice: nativeDisplayCopy('已放好 ngrok 程序。', 'ngrok is ready.') } : {})
        } catch (error) {
          return stateView({ error: errorText(error) })
        }
      }
      default:
        throw new Error('Unknown public gateway operation')
    }
  })
}
