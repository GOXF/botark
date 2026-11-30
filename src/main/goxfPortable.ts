/**
 * GOXF fork: portable mode, on upstream's resolver (src/main/portableDataDir.ts).
 *
 * Upstream picks the data folder: --user-data-dir, then <exe dir>/BotArkData for
 * electron-builder's portable exe (PORTABLE_EXECUTABLE_DIR), then a BotArkData
 * folder or .botark-portable marker next to BotArk.exe (zip build), then the
 * legacy bothub folder, else the default. Before that, an old fork BotArk-Data
 * folder is renamed to BotArkData (goxfPortableMigrate.ts).
 *
 * Imported FIRST in src/main/index.ts so it runs before any module touches
 * userData and before app ready (setPath after ready does not move sessions).
 */
import { dirname } from 'node:path'
import { app } from 'electron'
import { resolveUserDataDir } from './portableDataDir'
import { migrateLegacyPortableDir, type PortableMigration } from './goxfPortableMigrate'

function programDir(): string | null {
  const launcherDir = (process.env.PORTABLE_EXECUTABLE_DIR || '').trim()
  if (launcherDir) return launcherDir
  return app.isPackaged && process.platform !== 'darwin' ? dirname(app.getPath('exe')) : null
}

const anchor = programDir()
export const PORTABLE_MIGRATION: PortableMigration = anchor ? migrateLegacyPortableDir(anchor) : { kind: 'none' }

// Unit tests import this module with a stubbed electron; there is nothing to resolve then.
const hasElectronApp = typeof app?.getPath === 'function'
const resolution = !hasElectronApp
  ? { source: 'default' as const, dir: '', warning: undefined }
  : PORTABLE_MIGRATION.kind === 'failed'
  ? { source: 'portable' as const, dir: PORTABLE_MIGRATION.legacy, warning: undefined }
  : resolveUserDataDir({
    argv: process.argv,
    env: process.env,
    platform: process.platform,
    execPath: process.execPath,
    exePath: app.getPath('exe'),
    appDataPath: app.getPath('appData'),
    defaultUserDataPath: app.getPath('userData')
  })
if (resolution.warning) console.warn(resolution.warning)
if (PORTABLE_MIGRATION.kind !== 'none') console.warn('[goxf] portable data folder:', JSON.stringify(PORTABLE_MIGRATION))

/** Where accounts, sessions and the goxf logs live in a portable build; null otherwise. */
export const PORTABLE_DATA_DIR = resolution.source === 'portable' ? resolution.dir : null
/** Program folder the self-updater replaces (Windows portable builds only). */
export const PORTABLE_DIR = PORTABLE_DATA_DIR && process.platform === 'win32' ? dirname(PORTABLE_DATA_DIR) : null
/** Only set for the single-exe build; the zip build cannot self-replace. */
export const PORTABLE_FILE = (process.env.PORTABLE_EXECUTABLE_FILE || '').trim() || null

export function isPortable(): boolean {
  return PORTABLE_DATA_DIR !== null
}

if (hasElectronApp) try {
  app.setPath('userData', resolution.dir)
  // Session data (cookies, IndexedDB, Partitions/<persist:name>) defaults to
  // userData; pin it explicitly so every persist: partition lands here too.
  app.setPath('sessionData', resolution.dir)
} catch (error) {
  console.error('[goxf] could not set the data folder, using default userData:', error)
}
