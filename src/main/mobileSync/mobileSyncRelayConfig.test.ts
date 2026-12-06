import { describe, expect, it } from 'vitest'
import {
  FRPC_ASSETS,
  RELAY_CERT_FAILED,
  RELAY_NO_TOKEN_HINT,
  RELAY_URL,
  buildFrpcToml,
  nextRelayStatus,
  relayHostEntries,
  relayRestartDelayMs,
  relayStatusFromLog,
  relayStatusView,
  selectFrpcAsset,
  type RelayStatus
} from './mobileSyncRelayConfig'

const CA = '/tmp/botark/lets-encrypt-roots.pem'

describe('buildFrpcToml', () => {
  it('forwards the relay remote port to the local mobile sync port over TLS, token only as an env template', () => {
    const toml = buildFrpcToml(19472, CA)
    expect(toml).toContain('serverAddr = "botark-m.haisiku.com"')
    expect(toml).toContain('serverPort = 7000')
    expect(toml).toContain('transport.tls.enable = true')
    expect(toml).toContain('auth.method = "token"')
    expect(toml).toContain('auth.token = "{{ .Envs.BOTARK_FRP_TOKEN }}"')
    expect(toml).toContain('type = "tcp"')
    expect(toml).toContain('localIP = "127.0.0.1"')
    expect(toml).toContain('localPort = 19472')
    expect(toml).toContain('remotePort = 18792')
    expect(toml).toContain('loginFailExit = false')
    // Exactly one auth.token line, and it is the template.
    expect(toml.match(/auth\.token/g)).toHaveLength(1)
  })

  it('verifies the frps certificate: serverName + bundled CA file (frp 0.72 skips verification without a CA)', () => {
    const toml = buildFrpcToml(19472, 'C:\\Users\\张三\\AppData\\Roaming\\BotArk\\frpc\\0.72.0\\lets-encrypt-roots.pem')
    expect(toml).toContain('transport.tls.serverName = "botark-m.haisiku.com"')
    expect(toml).toContain(
      'transport.tls.trustedCaFile = "C:\\\\Users\\\\张三\\\\AppData\\\\Roaming\\\\BotArk\\\\frpc\\\\0.72.0\\\\lets-encrypt-roots.pem"'
    )
    expect(toml).not.toMatch(/insecureSkipVerify|useSystemCa/i)
    expect(() => buildFrpcToml(19472, '')).toThrow()
    expect(() => buildFrpcToml(19472, 'a"\ninjected = 1')).toThrow()
    expect(() => buildFrpcToml(19472, '{{ .Envs.X }}')).toThrow()
  })

  it('rejects bad ports and server addresses instead of writing a broken config', () => {
    expect(() => buildFrpcToml(0, CA)).toThrow()
    expect(() => buildFrpcToml(70000, CA)).toThrow()
    expect(() => buildFrpcToml(19472, CA, { remotePort: -1 })).toThrow()
    expect(() => buildFrpcToml(19472, CA, { serverAddr: 'x"\ninjected = 1' })).toThrow()
  })
})

describe('frpc asset pinning', () => {
  it('pins the official frp 0.72.0 Windows zips by SHA-256', () => {
    expect(selectFrpcAsset('win32', 'x64')?.file).toBe('frp_0.72.0_windows_amd64.zip')
    expect(selectFrpcAsset('win32', 'x64')?.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(selectFrpcAsset('darwin', 'arm64')).toBeNull()
    for (const a of Object.values(FRPC_ASSETS)) expect(a.size).toBeGreaterThan(1_000_000)
  })
})

describe('relay host entries', () => {
  it('advertises the relay address only while a token is saved', () => {
    expect(relayHostEntries(false)).toEqual([])
    expect(relayHostEntries(true)).toEqual([{ host: RELAY_URL, kind: 'relay' }])
    expect(RELAY_URL).toBe('wss://botark-m.haisiku.com')
  })
})

describe('relayStatusFromLog (frpc 0.72 log lines)', () => {
  it('maps real frpc lines to fixed texts', () => {
    expect(relayStatusFromLog('2026-12-06 10:08:12.170 [I] [proxy/proxy_manager.go:173] [botark-mobile-sync] start proxy success')).toEqual({ state: 'connected' })
    expect(
      relayStatusFromLog("2026-12-06 10:08:12.170 [W] [client/service.go:380] connect to server error: token in login doesn't match token from configuration")
    ).toEqual({ state: 'failed', detail: '中转口令不对，请在下方重新填写' })
    expect(relayStatusFromLog('[W] [botark-mobile-sync] start error: port already used')?.state).toBe('failed')
    expect(relayStatusFromLog('[W] [botark-mobile-sync] start error: proxy name [botark-mobile-sync] is already in use')?.detail).toContain('另一台电脑')
    expect(relayStatusFromLog('connect to server error: dial tcp 1.2.3.4:7000: i/o timeout')?.detail).toContain('连不上')
    expect(relayStatusFromLog('[I] try to connect to server...')).toBeNull()
  })

  it('maps TLS certificate failures to the fixed text 服务器证书校验失败', () => {
    for (const line of [
      '[W] [client/service.go:380] connect to server error: tls: failed to verify certificate: x509: certificate signed by unknown authority',
      'login to the server failed: x509: certificate is valid for other.example.com, not botark-m.haisiku.com',
      'connect to server error: x509: certificate has expired or is not yet valid'
    ]) {
      expect(relayStatusFromLog(line)).toEqual({ state: 'failed', detail: RELAY_CERT_FAILED })
    }
  })

  it('never echoes the log line (it could carry anything)', () => {
    const s = relayStatusFromLog('connect to server error: secret-abc login to the server failed')
    expect(JSON.stringify(s)).not.toContain('secret-abc')
  })
})

describe('nextRelayStatus state machine', () => {
  const off: RelayStatus = { state: 'off' }
  const on = (prev: RelayStatus) => nextRelayStatus(prev, { type: 'sync', running: true, hasToken: true })

  it('off → no-token hint when sync runs without a token, off again when sync stops', () => {
    const noToken = nextRelayStatus(off, { type: 'sync', running: true, hasToken: false })
    expect(noToken).toEqual({ state: 'no-token', detail: RELAY_NO_TOKEN_HINT })
    expect(nextRelayStatus(noToken, { type: 'sync', running: false, hasToken: false })).toEqual(off)
  })

  it('preparing → connecting → connected, and repeated syncs keep the current state', () => {
    let s = on(off)
    expect(s.state).toBe('preparing')
    s = nextRelayStatus(s, { type: 'spawned' })
    expect(s.state).toBe('connecting')
    s = nextRelayStatus(s, { type: 'log', line: '[x] start proxy success' })
    expect(s.state).toBe('connected')
    expect(on(s)).toBe(s)
  })

  it('keeps the failure reason across reconnect notices, then recovers on success', () => {
    let s = nextRelayStatus(on(off), { type: 'spawned' })
    s = nextRelayStatus(s, { type: 'log', line: "token in login doesn't match token from configuration" })
    expect(s).toMatchObject({ state: 'failed', detail: '中转口令不对，请在下方重新填写' })
    s = nextRelayStatus(s, { type: 'log', line: 'try to reconnect to server...' })
    expect(s.state).toBe('failed')
    s = nextRelayStatus(s, { type: 'log', line: 'start proxy success' })
    expect(s.state).toBe('connected')
  })

  it('exit and errors become failed; nothing but sync leaves off / no-token', () => {
    const connected: RelayStatus = { state: 'connected' }
    expect(nextRelayStatus(connected, { type: 'exit' }).state).toBe('failed')
    expect(nextRelayStatus(connected, { type: 'error', detail: '下载中转程序失败（HTTP 404）' })).toEqual({
      state: 'failed',
      detail: '下载中转程序失败（HTTP 404）'
    })
    expect(nextRelayStatus(off, { type: 'spawned' })).toBe(off)
    expect(nextRelayStatus({ state: 'no-token' }, { type: 'log', line: 'start proxy success' }).state).toBe('no-token')
  })

  it('builds the settings view and backs off restarts up to a minute', () => {
    expect(relayStatusView({ state: 'connected' }, true)).toEqual({ state: 'connected', url: RELAY_URL, hasToken: true })
    expect([0, 1, 2, 3, 9].map(relayRestartDelayMs)).toEqual([5000, 10000, 20000, 40000, 60000])
  })
})
