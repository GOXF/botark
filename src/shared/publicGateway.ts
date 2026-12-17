import type { PublicAddressInput, PublicAddressMode, PublicAddressTestResult, PublicAddressView } from './publicAddress'

/** GOXF #122 二期：设置 →「对外发布」。一个公网地址，三个入口共用统一网关。 */
export const PUBLIC_GATEWAY_CHANNEL = 'botark:public-gateway'

export type PublishEntry = 'dispatch' | 'control' | 'portal'

export type PublicGatewayExternalLink = 'ngrokSignup' | 'ngrokAuthtoken' | 'ngrokDownload' | 'chatgptConnectors'

export interface PublicGatewayStateView {
  address: PublicAddressView
  gateway: { running: boolean; publicBase?: string; mode?: PublicAddressMode; mounts: string[] }
  /** 找到的 ngrok 程序路径；没找到为空。 */
  ngrokBinary?: string
  /** 本机计数的本月用量（ngrok 免费版有月度额度）。 */
  usage: { month: string; requests: number; bytesIn: number }
  entries: {
    dispatch: { running: boolean; allowedCount: number; url?: string; bearerUrl?: string; expiresAt?: number }
    control: { published: boolean; available: boolean; url?: string; bearerUrl?: string; error?: string }
    portal: { published: boolean; open: number }
  }
  test?: PublicAddressTestResult
  error?: string
  notice?: string
}

export type PublicGatewayRequest =
  | { op: 'getState' }
  | { op: 'setAddress'; address: PublicAddressInput }
  | { op: 'setNgrokAuthtoken'; token: string | null }
  | { op: 'test' }
  | { op: 'setPublish'; entry: PublishEntry; on: boolean }
  | { op: 'rotatePathKey'; entry: 'dispatch' | 'control' }
  /** 把 Claude / Cursor / Codex 用的 mcp.json 片段（含 Bearer 令牌）写进剪贴板；令牌不经过渲染进程。 */
  | { op: 'copyHeaderConfig' }
  | { op: 'openExternal'; link: PublicGatewayExternalLink }
  /** 选一个已下载的 ngrok 程序，复制到 BotArk 数据目录的 bin 下。 */
  | { op: 'pickNgrokBinary' }

export interface PublicGatewayBridge {
  request(request: PublicGatewayRequest): Promise<PublicGatewayStateView>
}

export const EXTERNAL_LINKS: Record<PublicGatewayExternalLink, string> = {
  ngrokSignup: 'https://dashboard.ngrok.com/signup',
  ngrokAuthtoken: 'https://dashboard.ngrok.com/get-started/your-authtoken',
  ngrokDownload: 'https://ngrok.com/download',
  chatgptConnectors: 'https://chatgpt.com/#settings/Connectors'
}

/** Claude / Cursor / Codex 的 mcp.json 片段。令牌为空时用占位符（给界面预览）。 */
export function headerClientConfig(entries: { dispatchUrl?: string; dispatchToken?: string; controlUrl?: string; controlToken?: string }): string {
  const servers: Record<string, unknown> = {}
  if (entries.dispatchUrl) {
    servers['botark-dispatch'] = { url: entries.dispatchUrl, headers: { Authorization: `Bearer ${entries.dispatchToken ?? '<调度连接器令牌>'}` } }
  }
  if (entries.controlUrl) {
    servers['botark-control'] = { url: entries.controlUrl, headers: { Authorization: `Bearer ${entries.controlToken ?? '<MCP 控制口令>'}` } }
  }
  return JSON.stringify({ mcpServers: servers }, null, 2)
}
