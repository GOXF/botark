import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { migrateLegacyPortableDir, RENAMED_NOTE } from './goxfPortableMigrate'

const dirs: string[] = []
const program = () => {
  const dir = mkdtempSync(join(tmpdir(), 'goxf-migrate-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const seed = (dir: string, file = 'accounts.json') => {
  mkdirSync(join(dir, 'Partitions'), { recursive: true })
  writeFileSync(join(dir, file), '{"a":1}')
}

describe('migrateLegacyPortableDir', () => {
  it('does nothing without an old BotArk-Data', () => {
    const root = program()
    expect(migrateLegacyPortableDir(root)).toEqual({ kind: 'none' })
    expect(readdirSync(root)).toEqual([])
  })

  it('renames BotArk-Data to BotArkData and leaves a note', () => {
    const root = program()
    seed(join(root, 'BotArk-Data'))
    expect(migrateLegacyPortableDir(root)).toMatchObject({ kind: 'renamed' })
    expect(existsSync(join(root, 'BotArk-Data'))).toBe(false)
    expect(readFileSync(join(root, 'BotArkData', 'accounts.json'), 'utf8')).toBe('{"a":1}')
    expect(existsSync(join(root, 'BotArkData', 'Partitions'))).toBe(true)
    expect(existsSync(join(root, 'BotArkData', RENAMED_NOTE))).toBe(true)
  })

  it('replaces an empty BotArkData (or one with only a README)', () => {
    const root = program()
    seed(join(root, 'BotArk-Data'))
    mkdirSync(join(root, 'BotArkData'))
    writeFileSync(join(root, 'BotArkData', 'README.txt'), 'x')
    expect(migrateLegacyPortableDir(root)).toMatchObject({ kind: 'renamed' })
    expect(existsSync(join(root, 'BotArkData', 'accounts.json'))).toBe(true)
    expect(existsSync(join(root, 'BotArkData', 'README.txt'))).toBe(false)
  })

  it('leaves both alone when both hold data', () => {
    const root = program()
    seed(join(root, 'BotArk-Data'))
    seed(join(root, 'BotArkData'), 'other.json')
    expect(migrateLegacyPortableDir(root)).toMatchObject({ kind: 'both' })
    expect(existsSync(join(root, 'BotArk-Data', 'accounts.json'))).toBe(true)
    expect(existsSync(join(root, 'BotArkData', 'other.json'))).toBe(true)
  })

  it('is a no-op on the second start', () => {
    const root = program()
    seed(join(root, 'BotArk-Data'))
    migrateLegacyPortableDir(root)
    expect(migrateLegacyPortableDir(root)).toEqual({ kind: 'none' })
  })
})
