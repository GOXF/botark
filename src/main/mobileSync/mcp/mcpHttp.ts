/**
 * GOXF #96: MCP over Streamable HTTP (JSON responses, no SSE) at POST /mcp on the mobile-sync port,
 * so Wi-Fi / Tailscale / the #95 relay all reach it. Bearer = the MCP token (not a phone token).
 * Failed tokens count in an AuthFailureLimiter like #95's pairing; a locked source gets 429.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { MobileRelayCommand, MobileSendCommand, MobileSendResult, MobileWorkspaceSnapshot } from '@shared/mobileSync'
import { pageSessions, type MobileQuery, type MobileQueryResult } from '@shared/mobileSyncSessions'
import type { McpActionKind } from '@shared/mobileSyncMcp'
import { AuthFailureLimiter } from '../mobileSyncAuthLimiter'
import type { McpControl } from './mcpControl'
import { MCP_TOOLS, toolText, type ToolResult } from './mcpTools'

const MAX_MCP_BODY = 1024 * 1024
const PROTOCOL_VERSION = '2025-03-26'

export interface McpHttpDeps {
  control: McpControl
  snapshot: () => MobileWorkspaceSnapshot
  query: (q: MobileQuery) => Promise<MobileQueryResult>
  send: (command: MobileSendCommand) => Promise<MobileSendResult>
  command: (command: MobileRelayCommand) => void
  appVersion: string
  limiter?: AuthFailureLimiter
}

type RpcId = string | number | null
interface Rpc { jsonrpc?: string; id?: RpcId; method?: string; params?: Record<string, unknown> }

function reply(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

const rpcError = (id: RpcId, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > MAX_MCP_BODY) throw new Error('too large')
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')
}

const str = (v: unknown, max = 4000): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export class McpHttp {
  readonly limiter: AuthFailureLimiter

  constructor(private readonly deps: McpHttpDeps) {
    this.limiter = deps.limiter ?? new AuthFailureLimiter()
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method || 'GET').toUpperCase()
    const { control } = this.deps
    const ip = req.socket.remoteAddress
    const auth = String(req.headers['authorization'] || '')
    const verdict = control.authenticate(auth.startsWith('Bearer ') ? auth.slice(7) : '')
    if (verdict !== 'ok') {
      const retry = this.limiter.retryAfterSec(ip)
      if (retry > 0) return reply(res, 429, rpcError(null, -32001, '验证失败次数过多，请稍后再试'), { 'Retry-After': String(retry) })
      this.limiter.fail(ip)
      return reply(res, 401, rpcError(null, -32001, verdict === 'stale' ? '口令已在电脑上换新，请重新复制' : '口令不对'))
    }
    if (!control.getSettings().enabled) return reply(res, 403, rpcError(null, -32002, 'MCP 控制已在电脑上关闭'))
    const sessionId = str(req.headers['mcp-session-id'], 128)
    if (method === 'DELETE') {
      if (sessionId) control.disconnect(sessionId)
      return reply(res, 200, undefined)
    }
    if (method !== 'POST') return reply(res, 405, rpcError(null, -32000, 'Method not allowed'), { Allow: 'POST, DELETE' })

    let rpc: Rpc
    try {
      const raw = await readBody(req)
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return reply(res, 400, rpcError(null, -32600, 'One JSON-RPC request per POST'))
      rpc = raw as Rpc
    } catch {
      return reply(res, 400, rpcError(null, -32700, 'Parse error'))
    }
    const id = rpc.id ?? null
    if (rpc.method === 'initialize') {
      const info = rpc.params?.['clientInfo'] as Record<string, unknown> | undefined
      const newId = `mcps_${randomUUID().replace(/-/g, '')}`
      control.touchClient(newId, str(info?.['name'], 40) || 'AI')
      return reply(res, 200, {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: 'botark', version: this.deps.appVersion },
          instructions: 'BotArk 电脑端：列 Bot、列会话、读消息；给了权限还能发消息、再发一次、撤回。'
        }
      }, { 'Mcp-Session-Id': newId })
    }
    // A session the desktop 断开 (or an old token's) must initialize again.
    const client = sessionId ? control.touchClient(sessionId) : control.touchClient('anon', 'AI')
    if (!client) return reply(res, 404, rpcError(id, -32003, '连接已在电脑上断开，请重新连接'))
    if (rpc.id === undefined) return reply(res, 202, undefined) // notification
    if (rpc.method === 'ping') return reply(res, 200, { jsonrpc: '2.0', id, result: {} })
    if (rpc.method === 'tools/list') return reply(res, 200, { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } })
    if (rpc.method === 'tools/call') {
      const name = str(rpc.params?.['name'], 64)
      const args = (rpc.params?.['arguments'] ?? {}) as Record<string, unknown>
      const result = await this.callTool(client.name, name, args && typeof args === 'object' ? args : {})
      return reply(res, 200, { jsonrpc: '2.0', id, result })
    }
    return reply(res, 200, rpcError(id, -32601, 'Method not found'))
  }

  /** Exported for tests: one tool call as a named client. */
  async callTool(client: string, name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const snap = this.deps.snapshot()
    const botId = str(args['botId'], 256)
    const bot = snap.bots.find((b) => b.id === botId)
    const log = (text: string, tag?: string, tone?: 'ok' | 'err') =>
      this.deps.control.addLog({ at: Date.now(), client, text, ...(tag ? { tag } : {}), ...(tone ? { tone } : {}) })
    switch (name) {
      case 'list_bots': {
        const groups = new Map(snap.groups.map((g) => [g.id, g.name]))
        log(`列出了 Bot（${snap.bots.length} 个）`)
        return toolText(snap.bots.map((b) => ({
          botId: b.id, name: b.name, platform: b.platformId, group: b.groupId ? groups.get(b.groupId) : undefined,
          activeSessionId: b.activeSessionId, lastActivityAt: b.lastActivityAt
        })))
      }
      case 'list_sessions': {
        if (!bot) return toolText('没有这个 Bot，先用 list_bots 看 botId', true)
        const res = await this.deps.query({ kind: 'listSessions', botId })
        if (!res.ok || !('sessions' in res)) return toolText(res.ok ? '这个平台不支持列会话' : res.message, true)
        log(`列出了「${bot.name}」的会话`)
        return toolText(pageSessions(res.sessions, { offset: '0', limit: '20', q: str(args['query'], 100) || null }))
      }
      case 'read_messages': {
        if (!bot) return toolText('没有这个 Bot，先用 list_bots 看 botId', true)
        const limit = Math.min(50, Math.max(1, Number(args['limit']) || 20))
        const sessionId = str(args['sessionId'], 256)
        let list = snap.messages[botId] ?? []
        if (sessionId && sessionId !== bot.activeSessionId) {
          const res = await this.deps.query({ kind: 'loadSession', botId, sessionId })
          if (!res.ok || !('messages' in res)) return toolText(res.ok ? '这个平台不支持读历史会话' : res.message, true)
          list = res.messages
        }
        const tail = list.filter((m) => !m.recalled).slice(-limit)
        log(`读了「${bot.name}」最近 ${tail.length} 条`)
        return toolText(tail.map((m) => ({ messageId: m.id, role: m.role, text: m.text, createdAt: m.createdAt, delivery: m.delivery })))
      }
      case 'send_message':
      case 'retry_message':
      case 'recall_message':
        return this.act(client, name, bot, args, log)
      default:
        return toolText(`没有这个工具：${name}`, true)
    }
  }

  private async act(
    client: string, name: string, bot: MobileWorkspaceSnapshot['bots'][number] | undefined,
    args: Record<string, unknown>, log: (text: string, tag?: string, tone?: 'ok' | 'err') => void
  ): Promise<ToolResult> {
    const { control } = this.deps
    const kind: McpActionKind = name === 'send_message' ? 'send' : name === 'retry_message' ? 'retry' : 'recall'
    const verb = kind === 'send' ? '发消息给' : kind === 'retry' ? '再发一次给' : '撤回一条给'
    if (control.getSettings().access !== 'send') return toolText('电脑端设为「只读」：不能发消息、再发一次或撤回', true)
    if (!bot) return toolText('没有这个 Bot，先用 list_bots 看 botId', true)
    const text = str(args['text'], 20_000)
    const messageId = str(args['messageId'], 256)
    if (kind === 'send' && !text) return toolText('text 不能为空', true)
    const target = messageId ? this.deps.snapshot().messages[bot.id]?.find((m) => m.id === messageId) : undefined
    if (kind !== 'send' && !target) return toolText('没有这条消息，先用 read_messages 看 messageId', true)
    const outcome = await control.confirm({
      client, kind, botId: bot.id, botName: bot.name, ...(bot.activeSessionId ? { sessionId: bot.activeSessionId } : {}),
      text: kind === 'send' ? text : target?.text ?? ''
    })
    if (!outcome.allow) {
      log(`${verb} ${bot.name}`, outcome.by === 'timeout' ? '超时已拒绝' : '已拒绝', 'err')
      return toolText(outcome.by === 'timeout' ? '用户约 2 分钟没有确认，已自动拒绝' : '用户拒绝了这次操作', true)
    }
    // Settings may have been lowered while waiting.
    const now = control.getSettings()
    if (!now.enabled || now.access !== 'send') return toolText('权限已在等待时被降为只读', true)
    const tag = outcome.approvedBy === 'auto' ? '无需确认' : outcome.approvedBy === 'phone' ? '手机上允许' : '电脑上允许'
    if (kind !== 'send') {
      this.deps.command({ kind: kind === 'retry' ? 'retryMessage' : 'recallMessage', botId: bot.id, messageId })
      log(`${verb} ${bot.name}`, tag, 'ok')
      return toolText(kind === 'retry' ? '已让电脑再发一次' : '已撤回')
    }
    const via = { client, approvedBy: outcome.approvedBy, at: Date.now() }
    let result: MobileSendResult
    try {
      result = await this.deps.send({ botId: bot.id, text, clientMessageId: `mcp_${randomUUID().replace(/-/g, '')}`, via })
    } catch {
      result = { ok: false, status: 503, message: '电脑端没有确认收到' }
    }
    if (!result.ok) {
      control.noteFailure(client, bot.name, result.message)
      return toolText(`发送失败：${result.message}`, true)
    }
    log(`${verb} ${bot.name}`, tag, 'ok')
    return toolText({ ok: true, messageId: result.messageId, hint: '回复稍后用 read_messages 读' })
  }
}
