/**
 * GOXF fork: 软件默认代理 — what accounts on 跟随系统 (no proxy of their own) use,
 * plus the subscription download and the updater. Only a choice is stored here
 * (no secrets): the proxy itself stays encrypted in the proxy pool.
 *
 * `knownAccountIds` remembers the accounts that ever resolved through the
 * default, so startup can fail closed on their partitions before the renderer
 * runs (same as accounts with a proxy of their own).
 */
import { app } from 'electron'
import { join } from 'node:path'
import { readJsonFile, writeJsonAtomic } from './jsonFile'

export type DefaultProxyChoice = 'system' | 'direct' | 'pool'

export interface DefaultProxySetting {
  choice: DefaultProxyChoice
  /** Pool entry id when `choice === 'pool'`. */
  poolId?: string
}

interface StoreFile extends DefaultProxySetting {
  knownAccountIds?: string[]
}

const KNOWN_CAP = 2000
const SYSTEM: DefaultProxySetting = { choice: 'system' }

function storePath(): string {
  return join(app.getPath('userData'), 'goxf-default-proxy.json')
}

function isStore(raw: unknown): raw is StoreFile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const c = (raw as { choice?: unknown }).choice
  return c === 'system' || c === 'direct' || c === 'pool'
}

let cache: StoreFile | undefined

function read(): StoreFile {
  if (!cache) cache = readJsonFile<StoreFile>(storePath(), { ...SYSTEM }, isStore)
  return cache
}

function write(next: StoreFile): void {
  writeJsonAtomic(storePath(), next)
  cache = next
}

/** Normalised: a `pool` choice without an id reads as 跟随系统. */
export function readDefaultProxy(): DefaultProxySetting {
  const s = read()
  if (s.choice === 'pool') return typeof s.poolId === 'string' && s.poolId ? { choice: 'pool', poolId: s.poolId } : SYSTEM
  return { choice: s.choice }
}

export function parseDefaultProxy(value: unknown): DefaultProxySetting {
  if (!isStore(value)) throw new TypeError('Invalid default proxy')
  const v = value as StoreFile
  if (v.choice !== 'pool') return { choice: v.choice }
  if (typeof v.poolId !== 'string' || !v.poolId) throw new TypeError('Invalid default proxy pool id')
  return { choice: 'pool', poolId: v.poolId }
}

export function writeDefaultProxy(setting: DefaultProxySetting): void {
  const s = read()
  write({ ...setting, knownAccountIds: s.knownAccountIds })
}

/** Pool entries removed: a default pointing at one of them goes back to 跟随系统. Returns true when it changed. */
export function dropDefaultProxyPoolIds(removed: ReadonlySet<string>): boolean {
  const cur = readDefaultProxy()
  if (cur.choice !== 'pool' || !cur.poolId || !removed.has(cur.poolId)) return false
  writeDefaultProxy(SYSTEM)
  return true
}

export function knownDefaultAccounts(): string[] {
  return [...(read().knownAccountIds ?? [])]
}

export function rememberDefaultAccounts(ids: readonly string[]): void {
  const s = read()
  const known = new Set(s.knownAccountIds ?? [])
  const before = known.size
  for (const id of ids) if (typeof id === 'string' && id) known.add(id)
  if (known.size === before) return
  write({ ...s, knownAccountIds: [...known].slice(-KNOWN_CAP) })
}

/** Tests only. */
export function resetDefaultProxyCacheForTests(): void {
  cache = undefined
}
