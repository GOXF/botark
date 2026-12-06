/**
 * #95 方案 B（服务器中转）: pure pieces of the frpc tunnel — pinned frpc release, config text,
 * and the status state machine. No Electron, no I/O, so all of it is unit-tested.
 *
 * Path: phone → https/wss relay domain (Caddy) → frps 127.0.0.1:RELAY_REMOTE_PORT → frpc (this
 * desktop, TLS to frps) → 127.0.0.1:<mobile sync port>. The phone still sends its paired-device
 * Bearer token; the relay only forwards bytes.
 */
import type { MobileHostEntry, MobileRelayState, MobileRelayStatusView } from '@shared/mobileSync'

/** Default relay (用户 2026-12-06 17:27 北京：只自己用，中转默认开). */
export const RELAY_DOMAIN = 'botark-m.haisiku.com'
export const RELAY_URL = `wss://${RELAY_DOMAIN}`
/** frps bindPort on the relay server (/etc/frp/frps.toml). */
export const RELAY_SERVER_PORT = 7000
/** frps remote port Caddy forwards the relay domain to (in frps allowPorts). */
export const RELAY_REMOTE_PORT = 18792
export const RELAY_PROXY_NAME = 'botark-mobile-sync'
/** frpc reads the token from this env var via its config template; it is never written to disk in clear. */
export const RELAY_TOKEN_ENV = 'BOTARK_FRP_TOKEN'

export const FRP_VERSION = '0.72.0'
export const FRP_RELEASE_BASE = `https://github.com/fatedier/frp/releases/download/v${FRP_VERSION}/`

export interface FrpcAsset {
  file: string
  sha256: string
  size: number
}

/** key = `${process.platform}-${process.arch}`; digests from the GitHub release (frp_sha256_checksums.txt). */
export const FRPC_ASSETS: Record<string, FrpcAsset> = {
  'win32-x64': {
    file: `frp_${FRP_VERSION}_windows_amd64.zip`,
    sha256: '5197c1b69564089cdc229fc1260a0e25db1e722b1b7db45fe1542c3c43edf9ae',
    size: 14472216
  },
  'win32-arm64': {
    file: `frp_${FRP_VERSION}_windows_arm64.zip`,
    sha256: 'e4b83b66c4045971dd9a47cdef16dd02af471aaa6667dd303e63b1a669162927',
    size: 12679477
  }
}

export function selectFrpcAsset(platform: string = process.platform, arch: string = process.arch): FrpcAsset | null {
  return FRPC_ASSETS[`${platform}-${arch}`] ?? null
}

function assertPort(port: number, what: string): void {
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new RangeError(`${what} 端口无效`)
}

/** frpc TLS serverName: the relay's Let's Encrypt certificate is issued for this name. */
export const RELAY_TLS_SERVER_NAME = RELAY_DOMAIN
export const RELAY_CERT_FAILED = '服务器证书校验失败'

/**
 * frpc TOML. The token is a `{{ .Envs.* }}` template, filled from the child's environment at start.
 * `trustedCaFile` is required: in frp 0.72 an empty trustedCaFile (and no useSystemCa) means
 * InsecureSkipVerify (pkg/transport/tls.go newClientTLSConfig `default:` branch).
 */
export function buildFrpcToml(
  localPort: number,
  trustedCaFile: string,
  opts: { serverAddr?: string; serverPort?: number; remotePort?: number } = {}
): string {
  const serverPort = opts.serverPort ?? RELAY_SERVER_PORT
  const remotePort = opts.remotePort ?? RELAY_REMOTE_PORT
  assertPort(localPort, '本机')
  assertPort(serverPort, '服务器')
  assertPort(remotePort, '中转')
  const serverAddr = opts.serverAddr ?? RELAY_DOMAIN
  if (!/^[a-z0-9.-]+$/i.test(serverAddr)) throw new Error('中转服务器地址无效')
  if (!trustedCaFile || /[\u0000-\u001f"{}]/.test(trustedCaFile)) throw new Error('中转证书文件路径无效')
  return [
    `serverAddr = "${serverAddr}"`,
    `serverPort = ${serverPort}`,
    'loginFailExit = false',
    'auth.method = "token"',
    `auth.token = "{{ .Envs.${RELAY_TOKEN_ENV} }}"`,
    'transport.tls.enable = true',
    `transport.tls.serverName = "${RELAY_TLS_SERVER_NAME}"`,
    // JSON string escaping is valid TOML basic-string escaping (Windows backslashes become \\).
    `transport.tls.trustedCaFile = ${JSON.stringify(trustedCaFile)}`,
    'log.to = "console"',
    'log.level = "info"',
    'log.disablePrintColor = true',
    '',
    '[[proxies]]',
    `name = "${RELAY_PROXY_NAME}"`,
    'type = "tcp"',
    'localIP = "127.0.0.1"',
    `localPort = ${localPort}`,
    `remotePort = ${remotePort}`,
    ''
  ].join('\n')
}

/** Relay address the desktop advertises to phones (pairing QR + `hosts` push) while a token is set. */
export function relayHostEntries(hasToken: boolean, url: string = RELAY_URL): MobileHostEntry[] {
  return hasToken ? [{ host: url, kind: 'relay' }] : []
}

export type RelayEvent =
  /** Mobile sync started/stopped or the token was set/cleared. */
  | { type: 'sync'; running: boolean; hasToken: boolean }
  | { type: 'preparing' }
  | { type: 'spawned' }
  | { type: 'log'; line: string }
  | { type: 'exit' }
  | { type: 'error'; detail: string }

export interface RelayStatus {
  state: MobileRelayState
  detail?: string
}

export const RELAY_NO_TOKEN_HINT = '没填中转口令，出门时手机连不上；在家用 Wi-Fi / Tailscale 不受影响'

/** frpc log line → status. Only fixed texts leave here, never the line itself. */
export function relayStatusFromLog(line: string): RelayStatus | null {
  if (/start proxy success/i.test(line)) return { state: 'connected' }
  // Go crypto/tls + x509 errors (checked before the generic "connect to server error").
  if (/x509:|tls: failed to verify|certificate (signed by unknown|is not valid|is valid for|has expired)|unknown authority/i.test(line)) {
    return { state: 'failed', detail: RELAY_CERT_FAILED }
  }
  if (/token.*(doesn't|does not) match|authorization failed|authentication failed/i.test(line)) {
    return { state: 'failed', detail: '中转口令不对，请在下方重新填写' }
  }
  if (/proxy name .*already in use/i.test(line)) return { state: 'failed', detail: '另一台电脑正在用这个中转' }
  if (/port already used|port unavailable|address already in use/i.test(line)) {
    return { state: 'failed', detail: `服务器端口 ${RELAY_REMOTE_PORT} 被占用（可能另一台电脑在用）` }
  }
  if (/port not allowed/i.test(line)) return { state: 'failed', detail: `服务器不允许端口 ${RELAY_REMOTE_PORT}` }
  if (/connect to server error|login to the server failed|i\/o timeout|connection refused|no such host/i.test(line)) {
    return { state: 'failed', detail: '连不上中转服务器，稍后自动重试' }
  }
  if (/try to reconnect|reconnect to server/i.test(line)) return { state: 'connecting' }
  if (/login to server success/i.test(line)) return { state: 'connecting' }
  return null
}

/** The relay state machine. `sync` decides on/off; the rest only move within "on". */
export function nextRelayStatus(prev: RelayStatus, event: RelayEvent): RelayStatus {
  if (event.type === 'sync') {
    if (!event.running) return { state: 'off' }
    if (!event.hasToken) return { state: 'no-token', detail: RELAY_NO_TOKEN_HINT }
    return prev.state === 'off' || prev.state === 'no-token' ? { state: 'preparing' } : prev
  }
  if (prev.state === 'off' || prev.state === 'no-token') return prev
  switch (event.type) {
    case 'preparing':
      return { state: 'preparing' }
    case 'spawned':
      return { state: 'connecting' }
    case 'log': {
      const next = relayStatusFromLog(event.line)
      if (!next) return prev
      // A reconnect notice must not hide why the last attempt failed.
      if (next.state === 'connecting' && prev.state === 'failed') return prev
      return next
    }
    case 'exit':
      return prev.state === 'failed' ? prev : { state: 'failed', detail: '中转程序退出了，稍后自动重启' }
    case 'error':
      return { state: 'failed', detail: event.detail }
  }
}

export function relayStatusView(status: RelayStatus, hasToken: boolean, url: string = RELAY_URL): MobileRelayStatusView {
  return { state: status.state, url, hasToken, ...(status.detail ? { detail: status.detail } : {}) }
}

/** Restart delay after frpc exits: 5s, 10s, 20s … capped at 60s. */
export function relayRestartDelayMs(attempt: number): number {
  return Math.min(60_000, 5_000 * 2 ** Math.max(0, attempt))
}
