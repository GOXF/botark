import type { IncomingMessage, ServerResponse } from 'node:http'
import type { GatewayMount } from '../../publicAddress/gateway'
import { sharedGateway } from '../../publicAddress/sharedGateway'
import { ensurePathKey, getPublishSettings, rotatePathKey } from '../../publicAddress/store'
import { hashDispatchToken, verifyDispatchPathKey } from '../../mcp/dispatchServer'
import type { McpHub } from './mcpHub'

/**
 * GOXF #122 二期：「对外发布 → MCP 控制」开着、且手机同步在运行时，把 #96 的 MCP 控制
 * 挂到统一网关的 /control 下。
 *   /control          仍要 Bearer（MCP 控制口令），给 Claude / Cursor / Codex 这类能发请求头的客户端；
 *   /control/<密钥>   路径密钥，给只能选「不认证」的 ChatGPT / Dot；密钥对了才代填口令转给 #96。
 * 密钥错一律 404。不加空闲超时：开关开着就一直在线。
 */

const PATH_KEY_NAME = 'control'
const RETRY_DELAYS_MS = [5_000, 30_000, 120_000]

export interface ControlPublishView {
  published: boolean
  /** 手机同步在运行（MCP 控制只在它运行时存在）。 */
  available: boolean
  url?: string
  bearerUrl?: string
  error?: string
}

type HubLike = Pick<McpHub, 'handleMcp' | 'control'>

let hub: HubLike | null = null
let mount: GatewayMount | null = null
let mounting: Promise<void> | null = null
let pathKey: { key: string; hash: string } | null = null
let lastError: string | undefined
let retry = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null

async function currentKey(): Promise<{ key: string; hash: string }> {
  if (!pathKey) {
    const got = await ensurePathKey(PATH_KEY_NAME)
    pathKey = { key: got.key, hash: hashDispatchToken(got.key) }
  }
  return pathKey
}

/** 网关转来的请求（已去掉 /control 前缀）。导出给测试。 */
export async function handleControlRequest(target: HubLike, keyHash: string | undefined, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.headers.origin) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' }).end('{"error":"forbidden"}')
    return
  }
  const pathname = ((req.url ?? '/').split('?')[0] ?? '/').replace(/\/+$/, '') || '/'
  if (pathname !== '/') {
    const match = /^\/([^/]+)$/.exec(pathname)
    if (!match || !verifyDispatchPathKey(match[1], keyHash)) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' }).end('{"error":"not_found"}')
      return
    }
    req.headers.authorization = `Bearer ${target.control.revealToken()}`
  }
  await target.handleMcp(req, res)
}

function wanted(): boolean {
  return Boolean(hub) && getPublishSettings().control
}

async function doMount(): Promise<void> {
  if (mount || !hub) return
  const key = await currentKey()
  const own: { m: GatewayMount | null } = { m: null }
  own.m = await sharedGateway().mount({
    prefix: '/control',
    strip: true,
    handler: (req, res) => (hub ? handleControlRequest(hub, pathKey?.hash ?? key.hash, req, res) : undefined),
    onClosed: () => {
      if (mount !== own.m) return
      mount = null
      scheduleRetry()
    }
  })
  mount = own.m
  lastError = undefined
  retry = 0
}

function scheduleRetry(): void {
  if (retryTimer || !wanted()) return
  const delay = RETRY_DELAYS_MS[retry]
  if (delay === undefined) {
    lastError = lastError ?? '公网地址断开，已停止重连；关掉再打开开关可重试'
    return
  }
  retry++
  retryTimer = setTimeout(() => {
    retryTimer = null
    void syncControlPublish()
  }, delay)
  retryTimer.unref?.()
}

/** 手机同步启停、开关变化、换方式后调用；按需挂上或摘下。 */
export async function syncControlPublish(nextHub?: HubLike | null): Promise<void> {
  if (nextHub !== undefined) hub = nextHub
  if (mounting) await mounting
  mounting = (async () => {
    if (wanted()) {
      try {
        await doMount()
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error)
        scheduleRetry()
      }
    } else if (mount) {
      const m = mount
      mount = null
      await m.unmount()
    }
  })().finally(() => {
    mounting = null
  })
  await mounting
}

/** 开关从关到开时清掉重试计数。 */
export function resetControlPublishRetry(): void {
  retry = 0
  lastError = undefined
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = null
}

export async function rotateControlPathKey(): Promise<void> {
  const got = await rotatePathKey(PATH_KEY_NAME)
  pathKey = { key: got.key, hash: hashDispatchToken(got.key) }
}

export async function controlPublishView(): Promise<ControlPublishView> {
  const published = getPublishSettings().control
  const view: ControlPublishView = { published, available: Boolean(hub) }
  if (mount) {
    const key = await currentKey()
    view.url = `${mount.url}/${key.key}`
    view.bearerUrl = mount.url
  }
  if (published && lastError) view.error = lastError
  return view
}

/** Test hook */
export function resetControlPublishForTests(): void {
  hub = null
  mount = null
  mounting = null
  pathKey = null
  resetControlPublishRetry()
}
