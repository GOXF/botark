import { app, ipcMain, shell } from 'electron'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { downloadFileName } from '@shared/goxfDownload'
import { GOXF_OPEN_FILE_CHANNELS, isBlockedOpenName, type GoxfOpenFileRequest } from '@shared/goxfOpenFile'

/** Each open gets its own folder so two files with one name never overwrite each other. */
let seq = 0

export function registerOpenFileIpc(): void {
  ipcMain.handle(GOXF_OPEN_FILE_CHANNELS.open, async (_e, req: GoxfOpenFileRequest) => {
    try {
      if (req && 'url' in req) {
        if (!/^https?:\/\//i.test(req.url)) return { ok: false, error: 'Only http(s) links' }
        await shell.openExternal(req.url)
        return { ok: true }
      }
      const name = downloadFileName('', req?.name)
      if (isBlockedOpenName(name)) return { ok: false, error: 'This file type is not opened directly' }
      const data =
        typeof req.dataBase64 === 'string' ? Buffer.from(req.dataBase64, 'base64')
        : typeof req.text === 'string' ? Buffer.from(req.text, 'utf8')
        : null
      if (!data) return { ok: false, error: 'No file data' }
      const dir = join(app.getPath('temp'), 'BotArk-open', `${Date.now()}-${seq++}`)
      await mkdir(dir, { recursive: true })
      const path = join(dir, name)
      await writeFile(path, data)
      const err = await shell.openPath(path)
      return err ? { ok: false, error: err } : { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}
