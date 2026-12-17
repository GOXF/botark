import type { PublicAddressInput, PublicAddressMode, PublicAddressTestResult, PublicAddressView } from './publicAddress'
export const DISPATCH_MCP_CHANNEL = 'botark:dispatch-mcp'

export const DISPATCH_DOT_INSTRUCTION =
  'When I ask you to delegate to a BotArk/Grok agent, call delegate_task with only the current task content.'

export interface DispatchAgentTarget {
  accountId: string
  agentId: string
}

export interface DispatchGrokAgentOption {
  accountId: string
  agentId: string
  /** Canonical MCP `agent_id` exposed by `list_agents`. */
  id: string
  name: string
  description: string
  accountLabel: string
}

export interface DispatchMcpConfigView {
  allowedTargets: DispatchAgentTarget[]
  confirmEachTask: boolean
  hasToken: boolean
  tokenCreatedAtMs?: number
}

export interface DispatchMcpRuntimeView {
  running: boolean
  /** GOXF #122：当前隧道方式。 */
  mode?: PublicAddressMode
  /** GOXF #122：给只能发 Bearer 的客户端（Claude、Cursor、Codex、Hark）用的地址，不带路径密钥。 */
  bearerUrl?: string
  /** Public HTTPS MCP endpoint (https://….trycloudflare.com/mcp) when published. */
  mcpUrl?: string
  /** Loopback URL, kept in main-process diagnostics only when needed. */
  expiresAt?: number
  error?: string
}

export interface DispatchMcpStateView {
  config: DispatchMcpConfigView
  runtime: DispatchMcpRuntimeView
  /** Populated on `listAgents` for the allowlist picker in Settings. */
  agents?: DispatchGrokAgentOption[]
  /** Present only when the current process generated or revealed the session token. */
  token?: string
  /** GOXF #122：公网地址设置（方式、ngrok、自定义）。 */
  publicAddress?: PublicAddressView
  /** GOXF #122：路径密钥已加密持久化，重启后 mcpUrl 不变。 */
  pathKeyPersisted?: boolean
  /** GOXF #122：最近一次连通测试结果（只在 testPublicAddress 时返回）。 */
  test?: PublicAddressTestResult
}

export type DispatchMcpRequest =
  | { op: 'getState' }
  | { op: 'listAgents' }
  | { op: 'setAllowlist'; targets: DispatchAgentTarget[] }
  | { op: 'setConfirmEachTask'; enabled: boolean }
  | { op: 'revealToken' }
  | { op: 'rotateToken' }
  | { op: 'start' }
  | { op: 'stop' }
  // GOXF #122 公网地址
  | { op: 'setPublicAddress'; address: PublicAddressInput }
  | { op: 'setNgrokAuthtoken'; token: string | null }
  | { op: 'rotatePathKey' }
  | { op: 'testPublicAddress' }

export interface DispatchMcpBridge {
  request(request: DispatchMcpRequest): Promise<DispatchMcpStateView>
}
