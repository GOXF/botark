/**
 * GOXF #96: `mcp-control.json` in userData (0600). The token is sealed with Electron safeStorage;
 * when the keychain is unavailable nothing sealed is written and the token lasts until restart.
 */
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { readJsonFile, writeJsonAtomic } from '../../jsonFile'
import type { McpControlDeps, McpPersisted } from './mcpControl'

function canSeal(): boolean {
  try {
    return typeof safeStorage?.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

export function mcpStoreDeps(userDataDir: string): Pick<McpControlDeps, 'read' | 'write' | 'seal' | 'open'> {
  const path = join(userDataDir, 'mcp-control.json')
  return {
    read: () => readJsonFile<McpPersisted | null>(path, null, (raw) => Boolean(raw) && typeof raw === 'object'),
    write: (data) => writeJsonAtomic(path, data, 0o600),
    seal: (token) => (canSeal() ? safeStorage.encryptString(token).toString('base64') : null),
    open: (sealed) => {
      if (!canSeal()) return null
      try {
        return safeStorage.decryptString(Buffer.from(sealed, 'base64'))
      } catch {
        return null
      }
    }
  }
}
