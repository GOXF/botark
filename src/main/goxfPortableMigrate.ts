/**
 * GOXF fork only: one-time move of the old portable data folder to upstream's name.
 *
 * Fork builds up to v0.17.1-goxf kept portable data in <program dir>/BotArk-Data;
 * upstream (v0.18.0, src/main/portableDataDir.ts) uses <program dir>/BotArkData.
 * Runs before upstream's resolver so it finds the data under the new name.
 * Rename only (same folder, no copy). Rolling back to an old fork build means
 * renaming the folder back; RENAMED_NOTE inside says so.
 */
import { existsSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const LEGACY_DATA_DIRNAME = 'BotArk-Data'
export const DATA_DIRNAME = 'BotArkData'
export const RENAMED_NOTE = '从 BotArk-Data 改名而来.txt'

export type PortableMigration =
  | { kind: 'none' }
  | { kind: 'renamed'; from: string; to: string }
  /** Both folders hold data: nothing moved, the new one is used. */
  | { kind: 'both'; legacy: string; current: string }
  /** The rename failed (e.g. files in use); this run uses the old folder as is. */
  | { kind: 'failed'; legacy: string; error: string }

const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

/** Empty, or only what a package ships in it (a README). */
function isEmptyDataDir(dir: string): boolean {
  try {
    return readdirSync(dir).every((name) => /^readme(\.txt|\.md)?$/i.test(name))
  } catch {
    return false
  }
}

export function migrateLegacyPortableDir(programDir: string): PortableMigration {
  const legacy = join(programDir, LEGACY_DATA_DIRNAME)
  if (!isDir(legacy)) return { kind: 'none' }
  const current = join(programDir, DATA_DIRNAME)
  if (existsSync(current)) {
    if (!isDir(current) || !isEmptyDataDir(current)) return { kind: 'both', legacy, current }
  }
  try {
    // An empty BotArkData (e.g. brought by a package) gives way to the real data.
    if (existsSync(current)) rmSync(current, { recursive: true, force: true })
    renameSync(legacy, current)
  } catch (error) {
    return { kind: 'failed', legacy, error: error instanceof Error ? error.message : String(error) }
  }
  try {
    writeFileSync(
      join(current, RENAMED_NOTE),
      `${new Date().toISOString()} BotArk 把数据文件夹 BotArk-Data 改名为 BotArkData（跟随上游便携版）。\r\n` +
        '如需退回 v0.17.1-goxf 及更早版本，先退出 BotArk，再把本文件夹改回 BotArk-Data。\r\n'
    )
  } catch {
    /* the note is optional */
  }
  return { kind: 'renamed', from: legacy, to: current }
}
