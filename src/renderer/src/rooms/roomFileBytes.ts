/**
 * GOXF #83 群文件：取文件内容（要碰 bridge，所以不放在纯逻辑 roomFiles.ts 里）。
 * 用户附件 / 交来的用户附件在内存里；成员产出的文件按原平台账号去取（和聊天里的文件卡片同一条路）。
 * 取不到、超时都返回 undefined，由 planFileDelivery 改发摘要。
 */
import type { PlatformId } from '@adapters/types'
import { filesNeedingBytes, planFileDelivery, type FileBytes, type FileDelivery, type RoomFile } from './roomFiles'

const FETCH_TIMEOUT_MS = 15_000

async function fetchFileBytes(file: RoomFile): Promise<FileBytes> {
  if (file.dataBase64) return { dataBase64: file.dataBase64, mimeType: file.mimeType }
  if (!file.path || !file.scope?.accountId) return undefined
  const { fetchPlatformMediaBytes } = await import('@/components/chat/MediaPreview')
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), FETCH_TIMEOUT_MS))
  const got = await Promise.race([
    fetchPlatformMediaBytes(file.scope.accountId, { kind: file.mimeType.startsWith('image/') ? 'image' : 'file', path: file.path, name: file.name, mimeType: file.mimeType },
      { agentId: file.scope.agentId, sessionId: file.scope.sessionId }).catch(() => null),
    timeout
  ])
  return got?.dataBase64 ? { dataBase64: got.dataBase64, mimeType: got.mimeType } : undefined
}

/** 取需要的内容并按平台分流。 */
export async function deliverRoomFiles(platform: PlatformId, files: RoomFile[]): Promise<FileDelivery> {
  const need = filesNeedingBytes(platform, files)
  const bytes = new Map<string, FileBytes>()
  await Promise.all(need.map(async (f) => { bytes.set(f.id, await fetchFileBytes(f)) }))
  return planFileDelivery(platform, files, bytes)
}
