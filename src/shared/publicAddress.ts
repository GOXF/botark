/**
 * GOXF #122 公网地址：BotArk 对外发布 MCP / 网页入口时用哪条隧道。
 * 全局一个设置；第一期先给调度连接器用，第二期统一网关后三个入口共用。
 */
export type PublicAddressMode = 'temporary' | 'ngrok' | 'custom'

export const PUBLIC_ADDRESS_MODES: readonly PublicAddressMode[] = ['temporary', 'ngrok', 'custom']

export interface PublicAddressView {
  mode: PublicAddressMode
  /** ngrok authtoken 已加密保存（明文从不出主进程）。 */
  ngrokTokenSet: boolean
  /** 可选：ngrok 账号里的固定域名（xxx.ngrok-free.dev）；不填用账号默认开发域名。 */
  ngrokDomain?: string
  /** 自定义：公网基地址，如 https://mcp.example.com */
  customBaseUrl?: string
  /** 自定义：可选启动命令（如 frpc -c frpc.toml），BotArk 随连接器开关托管。 */
  customCommand?: string
  /** 本地固定监听端口（自定义模式反代用）；不填随机。 */
  localPort?: number
  /** 系统钥匙串可用：密钥能加密持久化，重启后地址不变。 */
  secretsPersisted: boolean
}

export interface PublicAddressInput {
  mode: PublicAddressMode
  ngrokDomain?: string
  customBaseUrl?: string
  customCommand?: string
  localPort?: number
}

export interface PublicAddressTestResult {
  ok: boolean
  publicBase?: string
  /** 从发出探针到收到回应的毫秒数。 */
  ms?: number
  error?: string
}

/** 规范化公网基地址：只收 http(s)，去掉末尾斜杠，不允许查询串、片段、账号密码。返回 undefined 表示无效。 */
export function normalizePublicBaseUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim()
  if (!text || text.length > 512) return undefined
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
  if (url.username || url.password || url.search || url.hash) return undefined
  const path = url.pathname.replace(/\/+$/, '')
  return `${url.protocol}//${url.host}${path}`
}

/** ngrok 域名：只收主机名（可带 https:// 前缀），返回小写主机名。 */
export function normalizeNgrokDomain(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const host = raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase()
  if (!host || host.length > 253) return undefined
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(host)) return undefined
  return host
}

export function normalizeLocalPort(raw: unknown): number | undefined {
  const n = typeof raw === 'string' && raw.trim() ? Number(raw) : raw
  if (typeof n !== 'number' || !Number.isInteger(n)) return undefined
  return n >= 1024 && n <= 65535 ? n : undefined
}
