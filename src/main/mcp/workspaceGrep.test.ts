import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { workspaceFile } from './workspaceFiles'
import { formatGrepHits, GREP_MAX_FILE_BYTES, GREP_TRUNCATED, grepText } from './workspaceGrep'

let dir: string, root: string
beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'grep-fixture-')))
  root = join(dir, 'root')
  await mkdir(root)
})
afterEach(() => rm(dir, { recursive: true, force: true }))

describe('grep tool', () => {
  it('reports line numbers with one line of context and stays inside the workspace', async () => {
    await writeFile(join(root, 'a.md'), 'one\ntwo needle\nthree\n')
    await writeFile(join(dir, 'outside.txt'), 'needle outside')
    await symlink(dir, join(root, 'up'), process.platform === 'win32' ? 'junction' : 'dir')
    const out = await workspaceFile(root, 'grep', { path: '.', query: 'NEEDLE' })
    expect(out).toBe('a.md-1-one\na.md:2:two needle\na.md-3-three')
    await expect(workspaceFile(root, 'grep', { path: '..', query: 'needle' })).rejects.toThrow()
    await expect(workspaceFile(root, 'grep', { path: 'up', query: 'needle' })).rejects.toThrow()
  })

  it('skips binary files, files over 1 MiB, node_modules and .git', async () => {
    await writeFile(join(root, 'bin.dat'), Buffer.from('needle\u0000bytes'))
    await writeFile(join(root, 'latin1.txt'), Buffer.from([0x6e, 0x65, 0x65, 0x64, 0x6c, 0x65, 0xe9, 0xff]))
    await writeFile(join(root, 'big.txt'), 'needle\n' + 'x'.repeat(GREP_MAX_FILE_BYTES))
    await mkdir(join(root, 'node_modules'))
    await writeFile(join(root, 'node_modules', 'dep.js'), 'needle')
    await mkdir(join(root, '.git'))
    await writeFile(join(root, '.git', 'config'), 'needle')
    await writeFile(join(root, 'ok.txt'), 'needle')
    expect(await workspaceFile(root, 'grep', { path: '.', query: 'needle' })).toBe('ok.txt:1:needle')
  })

  it('caps 5 hits per file and 200 in total', async () => {
    await writeFile(join(root, 'many.txt'), Array.from({ length: 20 }, (_, i) => `needle ${i}`).join('\n'))
    expect((await workspaceFile(root, 'grep', { path: 'many.txt', query: 'needle' })).match(/^many\.txt:\d+:/gm)).toHaveLength(5)
    for (let i = 0; i < 45; i++) await writeFile(join(root, `f${String(i).padStart(2, '0')}.txt`), 'needle\nneedle\nneedle\nneedle\nneedle\n')
    const out = await workspaceFile(root, 'grep', { path: '.', query: 'needle' })
    expect(out.match(/^f\d+\.txt:\d+:/gm)?.length ?? 0).toBeLessThanOrEqual(200)
    expect(out.match(/^[a-z0-9.]+:\d+:/gm)).toHaveLength(200)
    expect(out.endsWith(GREP_TRUNCATED)).toBe(true)
  })

  it('formats context like grep -C1 and clips long lines', () => {
    const hits = grepText('x.txt', 'a\nfind me ' + 'y'.repeat(400) + '\nb', 'find')
    expect(hits[0]!.line).toBe(2)
    expect(hits[0]!.text.length).toBeLessThan(260)
    expect(formatGrepHits([], false)).toBe('No matches')
  })
})
