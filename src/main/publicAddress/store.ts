import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import {
  PUBLIC_ADDRESS_MODES,
  normalizeLocalPort,
  normalizeNgrokDomain,
  normalizePublicBaseUrl,
  type PublicAddressInput,
  type PublicAddressMode,
  type PublicAddressView
} from '@shared/publicAddress'
import { readJsonFile, writeJsonAtomic } from '../jsonFile'
import { safeStorageBox, type SecretBox } from './secretBox'

/**
 * GOXF #122 公网地址设置：userData/botark-public-address.json（0600）。
 * 密钥（ngrok authtoken、各入口的路径密钥）用系统钥匙串加密后存 base64，明文不落盘、不走 IPC、不进日志。
 */

const STORE_FILE = 'botark-public-address.json'
const MAX_COMMAND_CHARS = 1000

export interface StoredPublicAddress {
  mode: PublicAddressMode
  ngrokTokenEnc?: string
  ngrokDomain?: string
  customBaseUrl?: string
  customCommand?: string
  localPort?: number
  /** 入口名 → 加密的路径密钥（如 dispatch）。 */
  pathKeysEnc: Record<string, string>
  /** GOXF #122 二期：哪些入口走统一网关对外发布（调度连接器以自身开关为准）。 */
  publish?: PublishSettings
}

export interface PublishSettings {
  portal: boolean
  control: boolean
}

const DEFAULT: StoredPublicAddress = { mode: 'temporary', pathKeysEnc: {} }

let box: SecretBox = safeStorageBox
let cached: StoredPublicAddress | undefined
/** 钥匙串不可用时的会话内密钥（重启即失效）。 */
const memoryKeys = new Map<string, string>()
let memoryNgrokToken: string | undefined

function storePath(): string {
  return join(app.getPath('userData'), STORE_FILE)
}

function sanitizeCommand(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const text = raw.trim()
  if (!text || text.length > MAX_COMMAND_CHARS || /[\r\n\0]/.test(text)) return undefined
  return text
}

export function sanitizeStoredPublicAddress(raw: unknown): StoredPublicAddress {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT, pathKeysEnc: {} }
  const rec = raw as Record<string, unknown>
  const mode = PUBLIC_ADDRESS_MODES.includes(rec['mode'] as PublicAddressMode) ? (rec['mode'] as PublicAddressMode) : 'temporary'
  const pathKeysEnc: Record<string, string> = {}
  const keys = rec['pathKeysEnc']
  if (keys && typeof keys === 'object' && !Array.isArray(keys)) {
    for (const [name, value] of Object.entries(keys as Record<string, unknown>)) {
      if (/^[a-z][a-z0-9-]{0,31}$/.test(name) && typeof value === 'string' && value.length < 4096) pathKeysEnc[name] = value
    }
  }
  const ngrokTokenEnc = typeof rec['ngrokTokenEnc'] === 'string' && rec['ngrokTokenEnc'].length < 4096 ? rec['ngrokTokenEnc'] : undefined
  const ngrokDomain = normalizeNgrokDomain(rec['ngrokDomain'])
  const customBaseUrl = normalizePublicBaseUrl(rec['customBaseUrl'])
  const customCommand = sanitizeCommand(rec['customCommand'])
  const localPort = normalizeLocalPort(rec['localPort'])
  const pub = rec['publish'] && typeof rec['publish'] === 'object' ? (rec['publish'] as Record<string, unknown>) : {}
  const publish: PublishSettings = { portal: pub['portal'] === true, control: pub['control'] === true }
  return {
    mode,
    ...(ngrokTokenEnc ? { ngrokTokenEnc } : {}),
    ...(ngrokDomain ? { ngrokDomain } : {}),
    ...(customBaseUrl ? { customBaseUrl } : {}),
    ...(customCommand ? { customCommand } : {}),
    ...(localPort ? { localPort } : {}),
    pathKeysEnc,
    ...(publish.portal || publish.control ? { publish } : {})
  }
}

export function getPublishSettings(): PublishSettings {
  const p = loadPublicAddress().publish
  return { portal: Boolean(p?.portal), control: Boolean(p?.control) }
}

export function setPublishSetting(entry: keyof PublishSettings, on: boolean): PublishSettings {
  const cfg = loadPublicAddress()
  const publish = { ...getPublishSettings(), [entry]: Boolean(on) }
  save({ ...cfg, publish })
  return publish
}

export function loadPublicAddress(): StoredPublicAddress {
  if (!cached) cached = sanitizeStoredPublicAddress(readJsonFile<unknown>(storePath(), {}, () => true))
  return cached
}

function save(next: StoredPublicAddress): void {
  const clean = sanitizeStoredPublicAddress(next)
  writeJsonAtomic(storePath(), clean, 0o600)
  cached = clean
}

export async function publicAddressView(): Promise<PublicAddressView> {
  const cfg = loadPublicAddress()
  return {
    mode: cfg.mode,
    ngrokTokenSet: Boolean(cfg.ngrokTokenEnc || memoryNgrokToken),
    ...(cfg.ngrokDomain ? { ngrokDomain: cfg.ngrokDomain } : {}),
    ...(cfg.customBaseUrl ? { customBaseUrl: cfg.customBaseUrl } : {}),
    ...(cfg.customCommand ? { customCommand: cfg.customCommand } : {}),
    ...(cfg.localPort ? { localPort: cfg.localPort } : {}),
    secretsPersisted: await box.available()
  }
}

/** 保存方式选择；校验不过抛中文错误。切到自定义必须有基地址。 */
export function setPublicAddress(input: PublicAddressInput): StoredPublicAddress {
  const cfg = loadPublicAddress()
  if (!PUBLIC_ADDRESS_MODES.includes(input.mode)) throw new Error('未知的公网地址方式')
  const ngrokDomainRaw = typeof input.ngrokDomain === 'string' ? input.ngrokDomain.trim() : ''
  const ngrokDomain = ngrokDomainRaw ? normalizeNgrokDomain(ngrokDomainRaw) : undefined
  if (ngrokDomainRaw && !ngrokDomain) throw new Error('ngrok 域名格式不对，例如 abc-123.ngrok-free.dev')
  const baseRaw = typeof input.customBaseUrl === 'string' ? input.customBaseUrl.trim() : ''
  const customBaseUrl = baseRaw ? normalizePublicBaseUrl(baseRaw) : undefined
  if (baseRaw && !customBaseUrl) throw new Error('公网基地址要以 https:// 开头，且不能带 ? 或 #')
  if (input.mode === 'custom' && !customBaseUrl) throw new Error('自定义方式需要填写公网基地址')
  const commandRaw = typeof input.customCommand === 'string' ? input.customCommand.trim() : ''
  const customCommand = commandRaw ? sanitizeCommand(commandRaw) : undefined
  if (commandRaw && !customCommand) throw new Error('启动命令只能是一行，且不超过 1000 字')
  const portRaw = input.localPort
  const localPort = portRaw === undefined || portRaw === null || (portRaw as unknown) === '' ? undefined : normalizeLocalPort(portRaw)
  if (portRaw !== undefined && portRaw !== null && (portRaw as unknown) !== '' && !localPort) throw new Error('本地端口要在 1024–65535 之间')
  const next: StoredPublicAddress = {
    mode: input.mode,
    ...(cfg.ngrokTokenEnc ? { ngrokTokenEnc: cfg.ngrokTokenEnc } : {}),
    ...(ngrokDomain ? { ngrokDomain } : {}),
    ...(customBaseUrl ? { customBaseUrl } : {}),
    ...(customCommand ? { customCommand } : {}),
    ...(localPort ? { localPort } : {}),
    pathKeysEnc: cfg.pathKeysEnc,
    ...(cfg.publish ? { publish: cfg.publish } : {})
  }
  save(next)
  return next
}

export async function setNgrokAuthtoken(token: string | null): Promise<void> {
  const cfg = loadPublicAddress()
  const text = typeof token === 'string' ? token.trim() : ''
  if (!text) {
    memoryNgrokToken = undefined
    const { ngrokTokenEnc: _drop, ...rest } = cfg
    save({ ...rest, pathKeysEnc: cfg.pathKeysEnc })
    return
  }
  if (text.length > 512 || !/^[A-Za-z0-9_\-.]+$/.test(text)) throw new Error('authtoken 格式不对，请从 ngrok 后台原样复制')
  if (await box.available()) {
    memoryNgrokToken = undefined
    save({ ...cfg, ngrokTokenEnc: await box.encrypt(text) })
  } else {
    memoryNgrokToken = text
  }
}

export async function readNgrokAuthtoken(): Promise<string | undefined> {
  if (memoryNgrokToken) return memoryNgrokToken
  const enc = loadPublicAddress().ngrokTokenEnc
  if (!enc) return undefined
  return (await box.decrypt(enc)) ?? undefined
}

/** 32 字节随机路径密钥（base64url，43 字符）。 */
export function generatePathKey(): string {
  return randomBytes(32).toString('base64url')
}

/** 取某入口的路径密钥；没有就生成并（能加密时）持久化。返回 persisted=false 表示只在本次运行有效。 */
export async function ensurePathKey(name: string): Promise<{ key: string; persisted: boolean }> {
  const mem = memoryKeys.get(name)
  if (mem) return { key: mem, persisted: false }
  const cfg = loadPublicAddress()
  const enc = cfg.pathKeysEnc[name]
  if (enc) {
    const plain = await box.decrypt(enc)
    if (plain && /^[A-Za-z0-9_-]{32,128}$/.test(plain)) return { key: plain, persisted: true }
  }
  return rotatePathKey(name)
}

export async function rotatePathKey(name: string): Promise<{ key: string; persisted: boolean }> {
  const key = generatePathKey()
  const cfg = loadPublicAddress()
  if (await box.available()) {
    memoryKeys.delete(name)
    save({ ...cfg, pathKeysEnc: { ...cfg.pathKeysEnc, [name]: await box.encrypt(key) } })
    return { key, persisted: true }
  }
  memoryKeys.set(name, key)
  return { key, persisted: false }
}

/** Test hooks */
export function setPublicAddressSecretBoxForTests(next: SecretBox): void {
  box = next
}

export function resetPublicAddressForTests(): void {
  cached = undefined
  memoryKeys.clear()
  memoryNgrokToken = undefined
  box = safeStorageBox
}
