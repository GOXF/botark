/**
 * GOXF #96: what mobileSyncServer.ts plugs in for MCP 控制 — the /mcp endpoint, the phone's
 * /api/mobile/v1/mcp* routes, and the view (with addresses) both ends render. Kept out of the server file.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { MobileHostEntry, MobileRelayStatusView } from '@shared/mobileSync'
import { MCP_PATH, readMcpPatch, type McpView } from '@shared/mobileSyncMcp'
import type { HubRequest, HubResponse } from '../mobileSyncSessionsHub'
import { McpControl, type McpControlDeps } from './mcpControl'
import { McpHttp, type McpHttpDeps } from './mcpHttp'

export interface McpHubDeps extends Omit<McpHttpDeps, 'control'> {
  store?: Pick<McpControlDeps, 'read' | 'write' | 'seal' | 'open'>
  hostEntries: () => MobileHostEntry[]
  port: () => number | null
  relay?: () => MobileRelayStatusView | undefined
  onChange: () => void
  confirmTtlMs?: number
}

export function mcpAddress(entry: MobileHostEntry, port: number): string {
  if (entry.kind === 'relay') return `https://${entry.host.replace(/^\w+:\/\//, '').replace(/\/+$/, '')}${MCP_PATH}`
  const host = entry.host.includes(':') ? `[${entry.host}]` : entry.host
  return `http://${host}:${port}${MCP_PATH}`
}

export class McpHub {
  readonly control: McpControl
  readonly http: McpHttp

  constructor(private readonly deps: McpHubDeps) {
    this.control = new McpControl({ ...deps.store, onChange: deps.onChange, confirmTtlMs: deps.confirmTtlMs })
    this.http = new McpHttp({ ...deps, control: this.control })
  }

  isMcpPath(pathname: string): boolean {
    return pathname === MCP_PATH || pathname === `${MCP_PATH}/`
  }

  handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    return this.http.handle(req, res)
  }

  view(): McpView {
    const port = this.deps.port()
    const relay = this.deps.relay?.()
    return {
      ...this.control.view(),
      addresses: port ? this.deps.hostEntries().map((e) => ({ kind: e.kind, url: mcpAddress(e, port) })) : [],
      relayOk: !relay || relay.state === 'off' || relay.state === 'connected'
    }
  }

  /** Phone routes; null = not an MCP route. A phone may only lower the settings (checked here, not just in its UI). */
  async handlePhone(req: HubRequest): Promise<HubResponse | null> {
    const { method, pathname } = req
    if (!pathname.startsWith('/api/mobile/v1/mcp')) return null
    const ok = (extra: Record<string, unknown> = {}): HubResponse => ({ status: 200, body: { ok: true, mcp: this.view(), ...extra } })
    if (method === 'GET' && pathname === '/api/mobile/v1/mcp') return ok()
    if (method === 'GET' && pathname === '/api/mobile/v1/mcp/token') return { status: 200, body: { ok: true, token: this.control.revealToken() } }
    if (method === 'POST' && pathname === '/api/mobile/v1/mcp/settings') {
      const result = this.control.update(readMcpPatch(await req.readBody()), 'phone')
      return result.ok ? ok() : { status: 403, body: { ok: false, message: result.message, mcp: this.view() } }
    }
    if (method === 'POST' && pathname === '/api/mobile/v1/mcp/token/rotate') {
      this.control.rotateToken()
      return ok()
    }
    const disconnect = /^\/api\/mobile\/v1\/mcp\/clients\/([^/]+)\/disconnect$/.exec(pathname)
    if (method === 'POST' && disconnect) {
      this.control.disconnect(decodeURIComponent(disconnect[1]!))
      return ok()
    }
    const confirm = /^\/api\/mobile\/v1\/mcp\/confirm\/([^/]+)$/.exec(pathname)
    if (method === 'POST' && confirm) {
      const body = await req.readBody()
      const result = this.control.decide(decodeURIComponent(confirm[1]!), body['allow'] === true, 'phone', body['quiet'] === true)
      if (!result.ok) return { status: 404, body: { ok: false, message: result.message } }
      return ok({ already: result.already, record: result.record })
    }
    return { status: 404, body: { ok: false, message: 'Not found' } }
  }
}
