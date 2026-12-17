import { BrowserWindow, dialog, ipcMain } from 'electron'
import {
  DISPATCH_MCP_CHANNEL,
  type DispatchAgentTarget,
  type DispatchMcpRequest,
  type DispatchMcpStateView
} from '@shared/dispatchMcp'
import type { PublicAddressMode, PublicAddressTestResult } from '@shared/publicAddress'
import { nativeDisplayCopy } from '../nativeDisplayCopy'
import type { GatewayMount } from '../publicAddress/gateway'
import type { FetchLike } from '../publicAddress/probe'
import {
  modeLabel,
  publicAddressProblem,
  setSharedGatewayProbeOptions,
  setSharedGatewayTunnelEnabled,
  sharedGateway,
  sharedGatewayTunnelEnabled,
  testPublicAddress
} from '../publicAddress/sharedGateway'
import {
  ensurePathKey,
  loadPublicAddress,
  publicAddressView,
  rotatePathKey,
  setNgrokAuthtoken,
  setPublicAddress
} from '../publicAddress/store'
import { listGrokAgentsForAccounts, runDelegatedGrokTask } from './dispatchGrok'
import {
  createDispatchMcpHandler,
  generateDispatchToken,
  hashDispatchToken,
  type DispatchMcpHandler
} from './dispatchServer'
import { loadDispatchMcpConfig, sanitizeDispatchTargets, saveDispatchMcpConfig, type StoredDispatchMcpConfig } from './dispatchStore'

const DEFAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000

const PATH_KEY_NAME = 'dispatch'

interface ActiveConnector {
  handler: DispatchMcpHandler
  /** GOXF #122 二期：挂在统一网关 /mcp 下。 */
  mount: GatewayMount
  mode: PublicAddressMode
  /** 公网基地址（测试时为本地地址），不带路径。 */
  publicBase: string
  expiresAt: number
  idleTimer: ReturnType<typeof setTimeout> | null
}

let cachedConfig: StoredDispatchMcpConfig | undefined
/** Kept only in main-process memory for the current session so the user can copy it; never logged or written to disk. */
let sessionToken: string | undefined
let active: ActiveConnector | undefined
let pendingStart: Promise<DispatchMcpStateView> | undefined
let currentOwner: (() => BrowserWindow | null) | null = null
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
  if (sharedGatewayTunnelEnabled()) {
    const problem = await publicAddressProblem(addr)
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
  const handler = createDispatchMcpHandler({
    getTokenHash: () => config().tokenSha256,
    getPathKeyHash: () => pathKey?.hash,
    getAllowlist: () => config().allowedTargets,
    listAgents: listAllowedAgents,
    runTask: runDelegatedGrokTask,
    shouldConfirmTask: () => config().confirmEachTask,
    confirmTask: confirmTaskDispatch,
    onActivity: touchConnector
  })
  let connectorRef: ActiveConnector | undefined
  let mount: GatewayMount
  try {
    mount = await sharedGateway().mount({
      prefix: '/mcp',
      handler: (req, res) => handler.handle(req, res),
      onClosed: () => {
        if (connectorRef && active === connectorRef) void stopDispatchConnector()
      }
    })
  } catch (error) {
    handler.abortAll()
    const msg = error instanceof Error ? error.message : String(error)
    return stateView({
      error: /EADDRINUSE/.test(msg)
        ? nativeDisplayCopy('本地端口 {0} 被占用，换一个端口或留空。', 'Local port {0} is in use; pick another or leave it blank.', [addr.localPort ?? ''])
        : msg
    })
  }

  const connector: ActiveConnector = {
    handler,
    mount,
    mode: mount.mode,
    publicBase: mount.publicBase,
    expiresAt: Date.now() + idleTimeoutMs,
    idleTimer: null
  }
  connectorRef = connector
  active = connector
  touchConnector()
  return stateView({ includeToken: true })
}

export async function stopDispatchConnector(): Promise<void> {
  const connector = active
  active = undefined
  if (!connector) return
  if (connector.idleTimer) clearTimeout(connector.idleTimer)
  connector.handler.abortAll()
  await connector.mount.unmount()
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
      case 'start':
        return startDispatchConnector(win)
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
        if (sharedGateway().isRunning) {
          await sharedGateway().stop(true)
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
        await rotateDispatchPathKey()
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

/** GOXF #122 二期：给「对外发布」页用的调度连接器摘要（不含明文 Bearer 令牌）。 */
export async function dispatchConnectorSummary(): Promise<{
  running: boolean
  allowedCount: number
  mcpUrl?: string
  bearerUrl?: string
  expiresAt?: number
  hasToken: boolean
}> {
  const cfg = config()
  const urls = active ? connectorUrls(active) : undefined
  return {
    running: Boolean(active),
    allowedCount: cfg.allowedTargets.length,
    hasToken: Boolean(cfg.tokenSha256),
    ...(active && urls ? { mcpUrl: urls.mcpUrl, bearerUrl: urls.bearerUrl, expiresAt: active.expiresAt } : {})
  }
}

/** 本次运行里的 Bearer 令牌（只给「复制配置」用；没有就新生成并替换旧的）。 */
export function dispatchSessionTokenForCopy(): string {
  return ensureSessionToken()
}

export async function startDispatchConnector(owner: BrowserWindow): Promise<DispatchMcpStateView> {
  if (pendingStart) return pendingStart
  const run = startConnectorInternal(owner).finally(() => {
    if (pendingStart === run) pendingStart = undefined
  })
  pendingStart = run
  return run
}

export async function rotateDispatchPathKey(): Promise<void> {
  const got = await rotatePathKey(PATH_KEY_NAME)
  pathKey = { ...got, hash: hashDispatchToken(got.key) }
}

/** Test hooks */
export function setDispatchTunnelEnabled(enabled: boolean): void {
  setSharedGatewayTunnelEnabled(enabled)
}

export function setDispatchIdleTimeoutMs(ms: number): void {
  idleTimeoutMs = ms
}

export function resetDispatchMcpForTests(): void {
  cachedConfig = undefined
  sessionToken = undefined
  pathKey = undefined
}

export function setDispatchProbeOptionsForTests(next: { fetchImpl?: FetchLike; attempts?: number; delayMs?: number; timeoutMs?: number }): void {
  setSharedGatewayProbeOptions(next)
}
