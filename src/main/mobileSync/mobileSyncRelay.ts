/**
 * #95 方案 B（服务器中转）: runs frpc while mobile sync is on and a relay token is saved.
 *
 * - Token: Electron safeStorage ciphertext in `<userData>/mobile-sync-relay.json` (0600), fail-closed.
 *   It reaches frpc only through the child's environment (config uses `{{ .Envs.* }}`).
 * - frpc: official frp release for this OS/arch, downloaded once into `<userData>/frpc/<version>/`
 *   after its SHA-256 matches the pinned digest. Never shipped in the repo or the installer.
 * - Status goes through the pure state machine in mobileSyncRelayConfig.ts.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { net, safeStorage } from 'electron'
import type { MobileHostEntry, MobileRelayStatusView } from '@shared/mobileSync'
import { extractZipExe, sha256 } from '../goxfMihomoAssets'
import { readJsonFile, writeJsonAtomic } from '../jsonFile'
import { LETS_ENCRYPT_ROOTS_PEM } from './letsEncryptRoots'
import {
  FRP_RELEASE_BASE,
  FRP_VERSION,
  RELAY_TOKEN_ENV,
  buildFrpcToml,
  nextRelayStatus,
  relayHostEntries,
  relayRestartDelayMs,
  relayStatusView,
  selectFrpcAsset,
  type RelayEvent,
  type RelayStatus
} from './mobileSyncRelayConfig'

interface RelayFile {
  tokenEnc?: string
}

const MAX_TOKEN_CHARS = 512

export class MobileSyncRelay {
  private status: RelayStatus = { state: 'off' }
  private child: ChildProcess | null = null
  private localPort: number | null = null
  private restartTimer: ReturnType<typeof setTimeout> | null = null
  private restartAttempt = 0
  private launching = false
  private generation = 0
  private readonly filePath: string
  private readonly binDir: string

  constructor(
    userData: string,
    private readonly onChange: () => void
  ) {
    this.filePath = join(userData, 'mobile-sync-relay.json')
    this.binDir = join(userData, 'frpc', FRP_VERSION)
    process.once('exit', () => this.child?.kill())
  }

  view(): MobileRelayStatusView {
    return relayStatusView(this.status, this.hasToken())
  }

  hasToken(): boolean {
    return Boolean(this.readFile().tokenEnc)
  }

  hostEntries(): MobileHostEntry[] {
    return relayHostEntries(this.hasToken())
  }

  /** Save (non-empty) or clear (empty) the relay token, then restart the tunnel with it. */
  setToken(raw: unknown): void {
    const token = typeof raw === 'string' ? raw.trim() : ''
    if (token.length > MAX_TOKEN_CHARS) throw new Error('中转口令太长')
    if (!token) {
      writeJsonAtomic(this.filePath, {}, 0o600)
    } else {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('系统钥匙串加密不可用，已拒绝明文保存中转口令')
      writeJsonAtomic(this.filePath, { tokenEnc: safeStorage.encryptString(token).toString('base64') }, 0o600)
    }
    this.killChild()
    this.status = { state: 'off' }
    this.restartAttempt = 0
    this.sync(this.localPort)
  }

  /** Mobile sync is listening on `localPort` (null = stopped). Idempotent. */
  sync(localPort: number | null): void {
    const portChanged = localPort !== this.localPort
    this.localPort = localPort
    if (portChanged) this.killChild()
    this.apply({ type: 'sync', running: localPort !== null, hasToken: this.hasToken() })
    if (this.status.state === 'preparing' && !this.child && !this.launching) void this.launch()
  }

  stop(): void {
    this.sync(null)
  }

  private apply(event: RelayEvent): void {
    const next = nextRelayStatus(this.status, event)
    if (next.state === this.status.state && next.detail === this.status.detail) return
    this.status = next
    if (next.state === 'connected') this.restartAttempt = 0
    this.onChange()
  }

  private readFile(): RelayFile {
    return readJsonFile<RelayFile>(this.filePath, {}, (raw) => Boolean(raw) && typeof raw === 'object')
  }

  private readToken(): string | null {
    const enc = this.readFile().tokenEnc
    if (!enc || !safeStorage.isEncryptionAvailable()) return null
    try {
      return safeStorage.decryptString(Buffer.from(enc, 'base64'))
    } catch {
      return null
    }
  }

  private async launch(): Promise<void> {
    const gen = ++this.generation
    const port = this.localPort
    if (port === null) return
    this.launching = true
    try {
      const token = this.readToken()
      if (!token) throw new Error('读不出已存的中转口令，请重新填写')
      const bin = await this.ensureFrpc()
      if (gen !== this.generation || this.localPort !== port) return
      const config = join(this.binDir, 'frpc.toml')
      const caFile = join(this.binDir, 'lets-encrypt-roots.pem')
      writeFileSync(caFile, LETS_ENCRYPT_ROOTS_PEM, { encoding: 'utf8', mode: 0o644 })
      writeFileSync(config, buildFrpcToml(port, caFile), { encoding: 'utf8', mode: 0o600 })
      const child = spawn(bin, ['-c', config], {
        env: { ...process.env, [RELAY_TOKEN_ENV]: token },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      })
      this.child = child
      this.apply({ type: 'spawned' })
      for (const stream of [child.stdout, child.stderr]) {
        if (!stream) continue
        createInterface({ input: stream }).on('line', (line) => {
          if (this.child === child) this.apply({ type: 'log', line })
        })
      }
      child.once('error', () => {
        if (this.child === child) this.apply({ type: 'error', detail: '中转程序启动失败' })
      })
      child.once('exit', () => {
        if (this.child !== child) return
        this.child = null
        this.apply({ type: 'exit' })
        this.scheduleRestart()
      })
    } catch (error) {
      if (gen !== this.generation) return
      this.apply({ type: 'error', detail: error instanceof Error ? error.message : '中转启动失败' })
      this.scheduleRestart()
    } finally {
      if (gen === this.generation) this.launching = false
    }
  }

  private scheduleRestart(): void {
    if (this.restartTimer || this.localPort === null || !this.hasToken()) return
    const delay = relayRestartDelayMs(this.restartAttempt++)
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      if (this.localPort === null || this.child || this.launching) return
      this.apply({ type: 'preparing' })
      void this.launch()
    }, delay)
    this.restartTimer.unref?.()
  }

  private killChild(): void {
    this.generation++
    this.launching = false
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    const child = this.child
    this.child = null
    child?.kill()
  }

  /** Path to a verified frpc for this machine, downloading the pinned release once. */
  private async ensureFrpc(): Promise<string> {
    const exe = join(this.binDir, process.platform === 'win32' ? 'frpc.exe' : 'frpc')
    if (existsSync(exe)) return exe
    const asset = selectFrpcAsset()
    if (!asset) throw new Error('本机系统暂不支持自动下载中转程序（目前只支持 Windows）')
    this.apply({ type: 'preparing' })
    const res = await net.fetch(FRP_RELEASE_BASE + asset.file, { redirect: 'follow' })
    if (!res.ok) throw new Error(`下载中转程序失败（HTTP ${res.status}）`)
    const zip = Buffer.from(await res.arrayBuffer())
    if (zip.length !== asset.size || sha256(zip) !== asset.sha256) throw new Error('中转程序校验不通过，已丢弃')
    const binary = extractZipExe(zip, /^frpc\.exe$/i, 'frpc.exe')
    mkdirSync(this.binDir, { recursive: true })
    const tmp = `${exe}.part`
    writeFileSync(tmp, binary, { mode: 0o755 })
    chmodSync(tmp, 0o755)
    renameSync(tmp, exe)
    return exe
  }
}
