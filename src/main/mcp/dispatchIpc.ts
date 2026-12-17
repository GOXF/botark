import { BrowserWindow, dialog, ipcMain } from 'electron'
import {
  DISPATCH_MCP_CHANNEL,
  type DispatchAgentTarget,
  type DispatchMcpRequest,
  type DispatchMcpStateView
} from '@shared/dispatchMcp'
import type { PublicAddressMode, PublicAddressTestResult } from '@shared/publicAddress'
import { nativeDisplayCopy } from '../nativeDisplayCopy'
import { newProbeNonce, probePublicBase, startProbeServer } from '../publicAddress/probe'
import {
  ensurePathKey,
  loadPublicAddress,
  publicAddressView,
  readNgrokAuthtoken,
  rotatePathKey,
  setNgrokAuthtoken,
  setPublicAddress,
  type StoredPublicAddress
} from '../publicAddress/store'
import { startTunnel, type TunnelHandle } from '../publicAddress/tunnels'
import { listGrokAgentsForAccounts, runDelegatedGrokTask } from './dispatchGrok'
import {
  generateDispatchToken,
  hashDispatchToken,
  startDispatchMcpServer,
  type RunningDispatchServer
} from './dispatchServer'
import { loadDispatchMcpConfig, sanitizeDispatchTargets, saveDispatchMcpConfig, type StoredDispatchMcpConfig } from './dispatchStore'

const DEFAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000

const PATH_KEY_NAME = 'dispatch'

interface ActiveConnector {
  server: RunningDispatchServer
  tunnel: TunnelHandle | null
  mode: PublicAddressMode
  /** 公网基地址（测试时为本地地址），不带路径。 */
  publicBase: string
  expiresAt: number
  idleTimer: ReturnType<typeof setTimeout> | null
  probeNonce?: string
}

let cachedConfig: StoredDispatchMcpConfig | undefined
/** Kept only in main-process memory for the current session so the user can copy it; never logged or written to disk. */
let sessionToken: string | undefined
let active: ActiveConnector | undefined
let pendingStart: Promise<DispatchMcpStateView> | undefined
let currentOwner: (() => BrowserWindow | null) | null = null
let tunnelEnabled = true
let idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS
let registered = false
/** GOXF #122：路径密钥明文只在主进程内存；磁盘上是系统钥匙串加密的密文。 */
let pathKey: { key: string; hash: string; persisted: boolean } | undefined

async function currentPathKey(): Promise<{ key: string; hash: string; persisted: boolean }> {
  if (!pathKey) {
    const got = await ensurePathKey(PATH_KEY_NAME)
    pathKey = { ...got, hash: hashDispatchToken(got.key) }
  }
  return pathKey
}

function connectorUrls(connector: ActiveConnector): { mcpUrl: string; bearerUrl: string } {
  return {
    mcpUrl: pathKey ? `${connector.publicBase}/mcp/${pathKey.key}` : `${connector.publicBase}/mcp`,
    bearerUrl: `${connector.publicBase}/mcp`
  }
}

function modeLabel(mode: PublicAddressMode): { zh: string; en: string } {
  if (mode === 'ngrok') return { zh: '固定 ngrok 地址', en: 'your fixed ngrok address' }
  if (mode === 'custom') return { zh: '你的自定义公网地址', en: 'your custom public address' }
  return { zh: '临时 HTTPS 隧道（trycloudflare.com）', en: 'a temporary HTTPS tunnel (trycloudflare.com)' }
}

function config(): StoredDispatchMcpConfig {
  if (!cachedConfig) cachedConfig = loadDispatchMcpConfig()
  return cachedConfig
}

function persist(next: StoredDispatchMcpConfig): void {
  saveDispatchMcpConfig(next)
  cachedConfig = next
}

function ensureSessionToken(): string {
  const cfg = config()
  if (sessionToken && cfg.tokenSha256 && hashDispatchToken(sessionToken) === cfg.tokenSha256) {
    return sessionToken
  }
  const token = generateDispatchToken()
  persist({
    ...cfg,
    tokenSha256: hashDispatchToken(token),
    tokenCreatedAtMs: Date.now()
  })
  sessionToken = token
  return token
}

function touchConnector(): void {
  if (!active) return
  if (active.idleTimer) clearTimeout(active.idleTimer)
  if (idleTimeoutMs > 0) {
    active.expiresAt = Date.now() + idleTimeoutMs
    active.idleTimer = setTimeout(() => {
      void stopDispatchConnector()
    }, idleTimeoutMs)
    active.idleTimer.unref?.()
  }
}

async function stateView(
  opts: { includeToken?: boolean; error?: string; test?: PublicAddressTestResult } = {}
): Promise<DispatchMcpStateView> {
  const cfg = config()
  const urls = active ? connectorUrls(active) : undefined
  return {
    config: {
      allowedTargets: cfg.allowedTargets,
      confirmEachTask: cfg.confirmEachTask,
      hasToken: Boolean(cfg.tokenSha256),
      ...(cfg.tokenCreatedAtMs ? { tokenCreatedAtMs: cfg.tokenCreatedAtMs } : {})
    },
    runtime: {
      running: Boolean(active),
      ...(active && urls
        ? { mcpUrl: urls.mcpUrl, bearerUrl: urls.bearerUrl, mode: active.mode, expiresAt: active.expiresAt }
        : {}),
      ...(opts.error ? { error: opts.error } : {})
    },
    ...(opts.includeToken && sessionToken ? { token: sessionToken } : {}),
    publicAddress: await publicAddressView(),
    ...(pathKey ? { pathKeyPersisted: pathKey.persisted } : {}),
    ...(opts.test ? { test: opts.test } : {})
  }
}

async function confirmPublicTunnel(owner: BrowserWindow, agentCount: number, mode: PublicAddressMode): Promise<boolean> {
  const label = modeLabel(mode)
  const idleMinutes = Math.max(1, Math.round(idleTimeoutMs / 60_000))
  const choice = await dialog.showMessageBox(owner, {
    type: 'question',
    message: nativeDisplayCopy(
      '为 ChatGPT / Dot 开启 BotArk 跨平台调度连接器？',
      'Enable the BotArk dispatch connector for ChatGPT / Dot?'
    ),
    detail:
      nativeDisplayCopy(
        '开启后将通过{1}发布一个专用 MCP 连接器，供你在 ChatGPT / Dot 私聊中把任务委派给已授权的 {0} 个 Grok Bot 智能体。\n\n',
        'This publishes a dedicated MCP connector through {1} so you can delegate tasks from a ChatGPT / Dot private chat to your {0} allowed Grok Bot agents.\n\n',
        [agentCount, nativeDisplayCopy(label.zh, label.en)]
      ) +
      nativeDisplayCopy(
        '• 仅允许访问你在设置中勾选的智能体，每次任务都在全新独立对话中运行\n• 地址里带随机 256 位专属密钥（也可用 Bearer 令牌），本地只存加密或哈希\n• 空闲 {0} 分钟后或点击停止、退出应用时自动关闭',
        '• Only the agents you checked in Settings are reachable; each task runs in a fresh, isolated conversation.\n• The URL carries a random 256-bit secret key (a Bearer token also works); only encrypted or hashed copies are stored.\n• Closes automatically after {0} minutes of inactivity, when you click Stop, or when BotArk quits.',
        [idleMinutes]
      ),
    buttons: [
      nativeDisplayCopy('取消', 'Cancel'),
      nativeDisplayCopy('开启连接器', 'Enable connector')
    ],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  })
  return choice.response === 1
}

async function confirmTaskDispatch(info: { agentName: string; task: string }): Promise<boolean> {
  const owner = currentOwner?.()
  if (!owner || owner.isDestroyed()) return false
  const preview = info.task.length > 1200 ? `${info.task.slice(0, 1200)}…` : info.task
  const choice = await dialog.showMessageBox(owner, {
    type: 'question',
    message: nativeDisplayCopy(
      'Dot / ChatGPT 请求委派任务给 {0}',
      'Dot / ChatGPT wants to delegate a task to {0}',
      [info.agentName]
    ),
    detail:
      nativeDisplayCopy(
        '以下内容将作为唯一消息发送到该智能体的一个全新对话：\n\n{0}\n\n允许发送本次任务？',
        'The following text will be sent as the only message in a fresh conversation with this agent:\n\n{0}\n\nSend this task?',
        [preview]
      ),
    buttons: [
      nativeDisplayCopy('拒绝', 'Decline'),
      nativeDisplayCopy('允许一次', 'Allow once')
    ],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  })
  return choice.response === 1
}

async function listAllowedAgents(targets: readonly DispatchAgentTarget[]) {
  if (targets.length === 0) return []
  const allowedKeys = new Set(targets.map((t) => `${t.accountId}:${t.agentId}`))
  const accountIds = [...new Set(targets.map((t) => t.accountId))]
  const agents = await listGrokAgentsForAccounts(accountIds)
  return agents.filter((agent) => allowedKeys.has(`${agent.accountId}:${agent.agentId}`))
}

async function tunnelOptions(addr: StoredPublicAddress, localUrl: string) {
  const ngrokAuthtoken = addr.mode === 'ngrok' ? await readNgrokAuthtoken() : undefined
  return {
    mode: addr.mode,
    localUrl,
    ...(ngrokAuthtoken ? { ngrokAuthtoken } : {}),
    ...(addr.ngrokDomain ? { ngrokDomain: addr.ngrokDomain } : {}),
    ...(addr.customBaseUrl ? { customBaseUrl: addr.customBaseUrl } : {}),
    ...(addr.customCommand ? { customCommand: addr.customCommand } : {})
  }
}

function addressProblem(addr: StoredPublicAddress, ngrokToken: string | undefined): string | undefined {
  if (addr.mode === 'ngrok' && !ngrokToken) {
    return nativeDisplayCopy('还没有填 ngrok authtoken。', 'Add your ngrok authtoken first.')
  }
  if (addr.mode === 'custom' && !addr.customBaseUrl) {
    return nativeDisplayCopy('自定义方式需要先填公网基地址。', 'Enter your public base URL first.')
  }
  return undefined
}

async function startConnectorInternal(owner: BrowserWindow): Promise<DispatchMcpStateView> {
  const cfg = config()
  if (cfg.allowedTargets.length === 0) {
    return stateView({
      error: nativeDisplayCopy(
        '请先在下方勾选至少一个允许委派的 Grok Bot 智能体。',
        'Select at least one Grok Bot agent below before enabling the connector.'
      )
    })
  }
  if (active) {
    touchConnector()
    ensureSessionToken()
    return stateView({ includeToken: true })
  }

  const addr = loadPublicAddress()
  if (tunnelEnabled) {
    const problem = addressProblem(addr, addr.mode === 'ngrok' ? await readNgrokAuthtoken() : undefined)
    if (problem) return stateView({ error: problem })
    const approved = await confirmPublicTunnel(owner, cfg.allowedTargets.length, addr.mode)
    if (!approved) {
      return stateView({
        error: nativeDisplayCopy('已取消开启跨平台调度连接器。', 'Connector setup was canceled.')
      })
    }
  }

  ensureSessionToken()
  await currentPathKey()
  let connectorRef: ActiveConnector | undefined
  let server: RunningDispatchServer
  try {
    server = await startDispatchMcpServer({
      getTokenHash: () => config().tokenSha256,
      getPathKeyHash: () => pathKey?.hash,
      getProbeNonce: () => connectorRef?.probeNonce,
      getAllowlist: () => config().allowedTargets,
      listAgents: listAllowedAgents,
      runTask: runDelegatedGrokTask,
      shouldConfirmTask: () => config().confirmEachTask,
      confirmTask: confirmTaskDispatch,
      onActivity: touchConnector,
      ...(tunnelEnabled && addr.mode === 'custom' && addr.localPort ? { port: addr.localPort } : {})
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return stateView({
      error: /EADDRINUSE/.test(msg)
        ? nativeDisplayCopy('本地端口 {0} 被占用，换一个端口或留空。', 'Local port {0} is in use; pick another or leave it blank.', [addr.localPort ?? ''])
        : msg
    })
  }

  let tunnel: TunnelHandle | null = null
  let publicBase = server.localUrl
  let mode: PublicAddressMode = addr.mode
  if (tunnelEnabled) {
    try {
      tunnel = await startTunnel(await tunnelOptions(addr, server.localUrl))
      publicBase = tunnel.publicBase
      mode = tunnel.mode
    } catch (error) {
      await server.close()
      return stateView({ error: error instanceof Error ? error.message : String(error) })
    }
  }

  const connector: ActiveConnector = {
    server,
    tunnel,
    mode,
    publicBase,
    expiresAt: Date.now() + idleTimeoutMs,
    idleTimer: null
  }
  connectorRef = connector
  active = connector
  tunnel?.onExit(() => {
    if (active === connector) void stopDispatchConnector()
  })
  touchConnector()
  return stateView({ includeToken: true })
}

/** GOXF #122：连通测试。连接器开着就测它的地址；没开就临时起探针服务 + 隧道测一下再关掉。 */
async function testPublicAddress(): Promise<PublicAddressTestResult> {
  if (active) {
    const nonce = newProbeNonce()
    active.probeNonce = nonce
    try {
      const result = await probePublicBase(active.publicBase, nonce, probeOptions)
      return { ...result, publicBase: active.publicBase }
    } finally {
      if (active) active.probeNonce = undefined
    }
  }
  if (!tunnelEnabled) return { ok: false, error: nativeDisplayCopy('测试模式未开隧道。', 'Tunnel disabled in tests.') }
  const addr = loadPublicAddress()
  const problem = addressProblem(addr, addr.mode === 'ngrok' ? await readNgrokAuthtoken() : undefined)
  if (problem) return { ok: false, error: problem }
  let probe: Awaited<ReturnType<typeof startProbeServer>>
  try {
    probe = await startProbeServer(addr.mode === 'custom' ? addr.localPort ?? 0 : 0)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  let tunnel: TunnelHandle | undefined
  try {
    tunnel = await startTunnel(await tunnelOptions(addr, probe.localUrl))
    const result = await probePublicBase(tunnel.publicBase, probe.nonce, probeOptions)
    return { ...result, publicBase: tunnel.publicBase }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  } finally {
    tunnel?.stop()
    await probe.close()
  }
}

let probeOptions: Parameters<typeof probePublicBase>[2] = {}

export async function stopDispatchConnector(): Promise<void> {
  const connector = active
  active = undefined
  if (!connector) return
  if (connector.idleTimer) clearTimeout(connector.idleTimer)
  connector.tunnel?.stop()
  await connector.server.close()
}

export function registerDispatchMcpIpc(owner: () => BrowserWindow | null): void {
  currentOwner = owner
  if (registered) return
  registered = true

  ipcMain.handle(DISPATCH_MCP_CHANNEL, async (event, request: DispatchMcpRequest): Promise<DispatchMcpStateView> => {
    const win = owner()
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) {
      throw new Error('Desktop window required')
    }
    switch (request.op) {
      case 'getState':
        return stateView()
      case 'listAgents': {
        const agents = await listGrokAgentsForAccounts()
        return { ...(await stateView()), agents }
      }
      case 'setAllowlist': {
        const targets = sanitizeDispatchTargets(request.targets)
        persist({ ...config(), allowedTargets: targets })
        return stateView()
      }
      case 'setConfirmEachTask': {
        persist({ ...config(), confirmEachTask: Boolean(request.enabled) })
        return stateView()
      }
      case 'revealToken': {
        const cfg = config()
        const matches = sessionToken && cfg.tokenSha256 && hashDispatchToken(sessionToken) === cfg.tokenSha256
        return stateView({ includeToken: Boolean(matches) })
      }
      case 'rotateToken': {
        const token = generateDispatchToken()
        persist({ ...config(), tokenSha256: hashDispatchToken(token), tokenCreatedAtMs: Date.now() })
        sessionToken = token
        return stateView({ includeToken: true })
      }
      case 'start': {
        if (pendingStart) return pendingStart
        const run = startConnectorInternal(win).finally(() => {
          if (pendingStart === run) pendingStart = undefined
        })
        pendingStart = run
        return run
      }
      case 'stop': {
        await stopDispatchConnector()
        return stateView()
      }
      case 'setPublicAddress': {
        try {
          setPublicAddress(request.address)
        } catch (error) {
          return stateView({ error: error instanceof Error ? error.message : String(error) })
        }
        if (active) {
          await stopDispatchConnector()
          return stateView({
            error: nativeDisplayCopy('公网地址方式已更改，连接器已停止，重新开启即生效。', 'Public address changed; the connector stopped. Enable it again to apply.')
          })
        }
        return stateView()
      }
      case 'setNgrokAuthtoken': {
        try {
          await setNgrokAuthtoken(request.token)
        } catch (error) {
          return stateView({ error: error instanceof Error ? error.message : String(error) })
        }
        return stateView()
      }
      case 'rotatePathKey': {
        const got = await rotatePathKey(PATH_KEY_NAME)
        pathKey = { ...got, hash: hashDispatchToken(got.key) }
        return stateView()
      }
      case 'testPublicAddress': {
        const test = await testPublicAddress()
        return stateView({ test })
      }
      default:
        throw new Error('Unknown dispatch connector operation')
    }
  })
}

/** Test hooks */
export function setDispatchTunnelEnabled(enabled: boolean): void {
  tunnelEnabled = enabled
}

export function setDispatchIdleTimeoutMs(ms: number): void {
  idleTimeoutMs = ms
}

export function resetDispatchMcpForTests(): void {
  cachedConfig = undefined
  sessionToken = undefined
  pathKey = undefined
}

export function setDispatchProbeOptionsForTests(next: Parameters<typeof probePublicBase>[2]): void {
  probeOptions = next
}
