/**
 * GOXF GX-021 (#85)：cdp.log，和 perf.log 同目录（便携版 BotArkData；非便携版不写）。
 * 只记平台、选择器版本、消息 id 前缀、状态和主机名，不记正文、不记带签名的地址。
 */
import { appendFileSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PORTABLE_DATA_DIR } from '../goxfPortable'

const MAX_LOG_BYTES = 256 * 1024

export function cdpLog(text: string): void {
  if (!PORTABLE_DATA_DIR) return
  const file = join(PORTABLE_DATA_DIR, 'cdp.log')
  try {
    if (statSync(file).size > MAX_LOG_BYTES) renameSync(file, `${file}.old`)
  } catch {
    // no log yet
  }
  try {
    appendFileSync(file, `${new Date().toISOString()} ${text}\n`)
  } catch {
    // logging must never break the app
  }
}
