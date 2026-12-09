/**
 * GOXF #83 群文件（效果图 v47-room-member-files，方案 docs/plans/rooms/feat-rooms-member-files.md）。
 * 纯逻辑，不碰 bridge：
 * - 清单：用户附件、成员回复带的文件（media）、别的群交来的文件，从消息里现算（不另存 rooms.json）；
 *   同名按出现先后编「第 N 版」。
 * - 传给下一位：这位成员上次发言之后群里新出现的、别人的文件（每个名字只取最新一版），
 *   平台收得了就作附件，收不了就改发「文件名、类型、大小、前 300 字」。
 * - 群间交接：「一起带过去」默认勾上 [FINAL] 自己带的和正文里点到名字的文件。
 * 思路参考 codex-host（LGPL-3.0）和 Pi Bot（docs/references/pibot.md），代码自写。
 */
import type { AttachmentMeta, MuseMediaPart, PlatformId } from '@adapters/types'
import { fileKind } from '@/components/chat/fileKind'
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import { platformAccepts } from './roomAttachments'
import { topicStartIndex } from './roomContext'

/** 群间交接带过去的一个文件：只带元数据和取回路径；内容在原平台，或（用户附件）只在内存里。 */
export interface CarriedFile {
  name: string
  mimeType: string
  size?: number
  /** 来源说明，如「开发组 · @Hark」。 */
  fromName: string
  /** 成员产出的文件：在原平台上的路径和读取它要用的账号 / 会话。 */
  path?: string
  source?: Pick<RoomMember, 'accountId' | 'platform' | 'agentId' | 'sessionId'>
  /** 用户附件：内存里的内容（不落盘，和 attachments 一样）。 */
  dataBase64?: string
}

export type RoomFileSource = 'attachment' | 'media' | 'carried'

export interface RoomFile {
  /** `${messageId}:${source}:${index}`，同一条消息里稳定。 */
  id: string
  name: string
  mimeType: string
  size?: number
  /** 产出它的成员；没有 = 你（或别的群交来的）。 */
  fromBotId?: string
  /** 显示用：「你」、成员名、交来的群。 */
  fromName: string
  messageId: string
  createdAt?: number
  source: RoomFileSource
  /** media / carried：平台上的路径。 */
  path?: string
  /** media / carried：读取它要用的账号 / 会话。 */
  scope?: Pick<RoomMember, 'accountId' | 'platform' | 'agentId' | 'sessionId'>
  /** attachment / carried：内存里的内容。 */
  dataBase64?: string
  /** 同名文件里的第几版（1 起）。 */
  version: number
  /** 同名文件一共几版。 */
  versions: number
}

/** 一次最多传几个文件给下一位。 */
export const MAX_TURN_FILES = 5
/** 收不了附件时摘要带的字数。 */
export const EXCERPT_CHARS = 300
/** 超过这个大小（字节）不作附件发，只发摘要。 */
export const MAX_ATTACH_BYTES = 20 * 1024 * 1024

const EXT_MIME: Record<string, string> = {
  html: 'text/html', htm: 'text/html', md: 'text/markdown', markdown: 'text/markdown', txt: 'text/plain',
  csv: 'text/csv', tsv: 'text/tab-separated-values', json: 'application/json', pdf: 'application/pdf',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', mp3: 'audio/mpeg', mp4: 'video/mp4'
}

export function guessMime(name: string, kind?: MuseMediaPart['kind']): string {
  const ext = /\.([a-z0-9]+)$/i.exec(name.replace(/[?#].*$/, ''))?.[1]?.toLowerCase()
  return (ext && EXT_MIME[ext]) || (kind === 'image' ? 'image/png' : 'application/octet-stream')
}

export function mediaName(part: Pick<MuseMediaPart, 'name' | 'path'>): string {
  const fromPath = /^data:/i.test(part.path) ? '' : decodeURIComponent(part.path.replace(/[?#].*$/, '').split('/').pop() ?? '')
  return part.name?.trim() || fromPath.trim() || '文件'
}

const nameKey = (name: string) => name.normalize('NFC').trim().toLowerCase()

function memberName(room: Pick<CollabRoom, 'members'>, message: RoomMessage): string {
  return room.members.find((m) => m.botId === message.authorBotId)?.name ?? message.author
}

/** 群里所有文件，按出现顺序；同名编版本。 */
export function roomFiles(room: Pick<CollabRoom, 'messages' | 'members'>): RoomFile[] {
  const raw: Array<Omit<RoomFile, 'version' | 'versions'>> = []
  for (const message of room.messages) {
    if (message.notice || message.localOnly || message.privateTo) continue
    const base = { messageId: message.id, createdAt: message.createdAt }
    ;(message.attachments ?? []).forEach((file: AttachmentMeta, i) => raw.push({
      ...base, id: `${message.id}:attachment:${i}`, source: 'attachment', name: file.name || '附件',
      mimeType: file.mimeType || guessMime(file.name), size: file.size, fromName: '你',
      ...(file.dataBase64 ? { dataBase64: file.dataBase64 } : {})
    }))
    if (message.authorBotId) {
      ;(message.media ?? []).forEach((part, i) => {
        if (/^data:/i.test(part.path) && !part.name) return
        const name = mediaName(part)
        raw.push({
          ...base, id: `${message.id}:media:${i}`, source: 'media', name, mimeType: part.mimeType || guessMime(name, part.kind),
          fromBotId: message.authorBotId, fromName: memberName(room, message), path: part.path,
          ...(message.mediaSource ? { scope: message.mediaSource } : {})
        })
      })
    }
    ;(message.carriedFiles ?? []).forEach((file, i) => raw.push({
      ...base, id: `${message.id}:carried:${i}`, source: 'carried', name: file.name, mimeType: file.mimeType || guessMime(file.name),
      size: file.size, fromName: file.fromName, path: file.path, scope: file.source,
      ...(file.dataBase64 ? { dataBase64: file.dataBase64 } : {})
    }))
  }
  const total = new Map<string, number>()
  for (const f of raw) total.set(nameKey(f.name), (total.get(nameKey(f.name)) ?? 0) + 1)
  const seen = new Map<string, number>()
  return raw.map((f) => {
    const key = nameKey(f.name)
    const version = (seen.get(key) ?? 0) + 1
    seen.set(key, version)
    return { ...f, version, versions: total.get(key)! }
  })
}

export interface RoomFileGroup {
  key: string
  name: string
  botId?: string
  /** 新的在前。 */
  files: RoomFile[]
}

/** 右栏「文件」页：你在最前，然后按成员顺序，再是已不在群里的人和交来的文件。 */
export function fileGroups(room: Pick<CollabRoom, 'messages' | 'members'>, files = roomFiles(room)): RoomFileGroup[] {
  const groups = new Map<string, RoomFileGroup>()
  for (const f of files) {
    const carriedFrom = f.source === 'carried' ? f.fromName.split(' · ')[0]! : ''
    const key = f.fromBotId ? `bot:${f.fromBotId}` : carriedFrom ? `carried:${carriedFrom}` : 'user'
    const name = f.fromBotId ? f.fromName : carriedFrom ? `${carriedFrom} 交来` : '你'
    const group = groups.get(key) ?? { key, name, ...(f.fromBotId ? { botId: f.fromBotId } : {}), files: [] }
    group.files.unshift(f)
    groups.set(key, group)
  }
  const order = (g: RoomFileGroup) => {
    if (g.key === 'user') return -1
    const i = room.members.findIndex((m) => m.botId === g.botId)
    return i >= 0 ? i : room.members.length
  }
  return [...groups.values()].sort((a, b) => order(a) - order(b))
}

/** 每个名字只留最新一版。 */
export function latestVersions(files: ReadonlyArray<RoomFile>): RoomFile[] {
  const last = new Map<string, RoomFile>()
  for (const f of files) last.set(nameKey(f.name), f)
  return files.filter((f) => last.get(nameKey(f.name)) === f)
}

/**
 * 这一棒要带给 member 的文件：它上次发言之后（本话题内）群里新出现的、不是它自己产出的文件，
 * 每个名字最新一版，最多 MAX_TURN_FILES 个（取最近的）。
 * 触发消息自己的用户附件不算在内：那些照原来的路子（sendableAttachments）发。
 * 典型：@Hark 发了 landing.html 并点名 @Grok → 轮到 Grok 时带上 landing.html。
 */
export function turnFiles(room: Pick<CollabRoom, 'messages' | 'members' | 'topicStartId'>, member: Pick<RoomMember, 'botId' | 'cursor'>, trigger?: Pick<RoomMessage, 'id'>): RoomFile[] {
  const from = Math.max(member.cursor, topicStartIndex(room))
  const end = trigger ? room.messages.findIndex((m) => m.id === trigger.id) : room.messages.length - 1
  if (end < 0) return []
  const window = new Set(room.messages.slice(from, end + 1).map((m) => m.id))
  const fresh = roomFiles(room).filter((f) => window.has(f.messageId) && f.fromBotId !== member.botId &&
    !(f.source === 'attachment' && f.messageId === trigger?.id))
  return latestVersions(fresh).slice(-MAX_TURN_FILES)
}

/** 读取到的文件内容（base64）；拿不到时为 undefined。 */
export type FileBytes = { dataBase64: string; mimeType?: string } | undefined

export function base64Size(dataBase64: string): number {
  const pad = dataBase64.endsWith('==') ? 2 : dataBase64.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((dataBase64.length * 3) / 4) - pad)
}

export function isTextFile(file: Pick<RoomFile, 'name' | 'mimeType'>): boolean {
  return ['html', 'markdown', 'table', 'text'].includes(fileKind(file.name, file.mimeType).kind)
}

/** 文本类文件的开头 max 字（UTF-8）；不是文本或解不开时返回 ''。 */
export function textExcerpt(dataBase64: string, max = EXCERPT_CHARS): string {
  try {
    // 只解开头一段就够：每字最多 4 字节，多取一点给多字节字符留余量。
    const head = dataBase64.slice(0, Math.ceil((max * 4 + 8) / 3) * 4)
    const bin = atob(head)
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/\uFFFD+$/, '')
    const chars = [...text.replace(/\r\n?/g, '\n').trim()]
    return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('')
  } catch {
    return ''
  }
}

export function formatFileSize(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '大小未知'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, '')} MB`
}

export const fileTypeLabel = (file: Pick<RoomFile, 'name' | 'mimeType'>) => fileKind(file.name, file.mimeType).label.split(' · ')[0]!

/** 「landing.html（来自 @Hark）」；你的文件写「（来自 你）」。 */
export function fileOrigin(file: Pick<RoomFile, 'name' | 'fromName' | 'fromBotId' | 'source'>): string {
  const from = file.fromBotId ? `@${file.fromName}` : file.fromName
  return `${file.name}（来自 ${from}）`
}

/** 其他成员提示词里的标签（看不见，只给 Bot）。 */
export function fileTag(file: Pick<RoomFile, 'name' | 'fromName' | 'fromBotId' | 'source'>): string {
  return `[文件：${fileOrigin(file)}]`
}

/** 带 media 的成员消息在提示词里多出的标签行。 */
export function mediaTags(message: RoomMessage, members: ReadonlyArray<Pick<RoomMember, 'botId' | 'name'>> = []): string[] {
  const carried = (message.carriedFiles ?? []).map((f) => fileTag({ name: f.name, fromName: f.fromName, source: 'carried' }))
  if (!message.authorBotId || !message.media?.length) return carried
  const fromName = members.find((m) => m.botId === message.authorBotId)?.name ?? message.author
  return [...message.media
    .filter((part) => !(/^data:/i.test(part.path) && !part.name))
    .map((part) => fileTag({ name: mediaName(part), fromName, fromBotId: message.authorBotId, source: 'media' })), ...carried]
}

export interface FileDelivery {
  /** 作附件发出去的。 */
  attach: Array<{ file: RoomFile; attachment: AttachmentMeta }>
  /** 改发摘要的，带原因。 */
  summarize: Array<{ file: RoomFile; reason: 'platform' | 'unavailable' | 'too-large'; size?: number; excerpt: string }>
}

/**
 * 按平台分流：收得了且拿到内容 → 附件；收不了 / 拿不到 / 太大 → 摘要（文本类带前 300 字）。
 * bytes 由调用方取（只为能发附件的和文本类去取）。
 */
export function planFileDelivery(platform: PlatformId, files: ReadonlyArray<RoomFile>, bytes: ReadonlyMap<string, FileBytes>): FileDelivery {
  const out: FileDelivery = { attach: [], summarize: [] }
  for (const file of files) {
    const got = bytes.get(file.id)
    const size = got ? base64Size(got.dataBase64) : file.size
    const mimeType = file.mimeType || got?.mimeType || 'application/octet-stream'
    const excerpt = got && isTextFile(file) ? textExcerpt(got.dataBase64) : ''
    if (!platformAccepts(platform, { mimeType })) out.summarize.push({ file, reason: 'platform', size, excerpt })
    else if (!got) out.summarize.push({ file, reason: 'unavailable', size, excerpt })
    else if ((size ?? 0) > MAX_ATTACH_BYTES) out.summarize.push({ file, reason: 'too-large', size, excerpt })
    else out.attach.push({ file, attachment: { id: `room-file-${file.id}`, name: file.name, size: size ?? 0, mimeType, dataBase64: got.dataBase64 } })
  }
  return out
}

/** 只为这些文件去取内容：平台收得了的，或者文本类（要摘前 300 字）。 */
export function filesNeedingBytes(platform: PlatformId, files: ReadonlyArray<RoomFile>): RoomFile[] {
  return files.filter((f) => platformAccepts(platform, f) || isTextFile(f))
}

/** 提示词里放的文件块：附件只点名，摘要写清名字、类型、大小、开头。 */
export function fileDeliveryBlock(delivery: FileDelivery): string {
  const lines: string[] = []
  if (delivery.attach.length) {
    lines.push(`随这条消息发给你的附件：${delivery.attach.map(({ file }) => fileOrigin(file)).join('、')}。`)
  }
  for (const s of delivery.summarize) {
    lines.push([
      `${fileTag(s.file)} ${fileTypeLabel(s.file)} · ${formatFileSize(s.size)}（附件没有发过来，下面是摘要）`,
      s.excerpt && `开头 ${EXCERPT_CHARS} 字：\n${s.excerpt}`
    ].filter(Boolean).join('\n'))
  }
  return lines.length ? `【群文件】\n${lines.join('\n\n')}` : ''
}

/** 群里的系统行（一行灰字）。 */
export function fileNotices(delivery: FileDelivery, member: Pick<RoomMember, 'name'>): Array<{ kind: 'sent' | 'summary'; text: string }> {
  const out: Array<{ kind: 'sent' | 'summary'; text: string }> = []
  if (delivery.attach.length) {
    out.push({ kind: 'sent', text: `${delivery.attach.map(({ file }) => fileOrigin(file)).join('、')}已作附件发给 @${member.name}` })
  }
  const refused = delivery.summarize.filter((s) => s.reason === 'platform')
  if (refused.length) {
    out.push({ kind: 'summary', text: `@${member.name} 收不了附件：${refused.map((s) => s.file.name).join('、')} 改发文件名、大小和前 ${EXCERPT_CHARS} 字` })
  }
  const missing = delivery.summarize.filter((s) => s.reason !== 'platform')
  if (missing.length) {
    out.push({ kind: 'summary', text: `${missing.map((s) => s.file.name).join('、')} 没取到内容或太大，只给 @${member.name} 发了文件名和大小` })
  }
  return out
}

/** 「一起带过去」默认勾上的：[FINAL] 自己带的文件，加上正文里点到名字的文件（最新一版）。 */
export function defaultCarryIds(files: ReadonlyArray<RoomFile>, final: Pick<RoomMessage, 'id' | 'text'>): string[] {
  const text = final.text.normalize('NFC').toLowerCase()
  const own = files.filter((f) => f.messageId === final.id)
  const named = latestVersions(files).filter((f) => f.messageId !== final.id && text.includes(nameKey(f.name)))
  return [...own, ...named].map((f) => f.id)
}

/** 交接时可选的文件：[FINAL] 及之前出现的，每个名字最新一版，加上 [FINAL] 自己的全部。 */
export function carryCandidates(room: Pick<CollabRoom, 'messages' | 'members'>, finalId: string): RoomFile[] {
  const end = room.messages.findIndex((m) => m.id === finalId)
  if (end < 0) return []
  const ids = new Set(room.messages.slice(0, end + 1).map((m) => m.id))
  const files = roomFiles(room).filter((f) => ids.has(f.messageId))
  const keep = new Set(latestVersions(files).map((f) => f.id))
  return files.filter((f) => keep.has(f.id) || f.messageId === finalId).reverse()
}

/** 选中的文件变成交给对方群的 CarriedFile。 */
export function toCarried(files: ReadonlyArray<RoomFile>, roomTitle: string): CarriedFile[] {
  return files.map((f) => ({
    name: f.name, mimeType: f.mimeType,
    ...(f.size !== undefined ? { size: f.size } : {}),
    fromName: f.source === 'carried' ? f.fromName : `${roomTitle} · ${f.fromBotId ? '@' : ''}${f.fromName}`,
    ...(f.path ? { path: f.path } : {}),
    ...(f.scope ? { source: f.scope } : {}),
    ...(f.dataBase64 ? { dataBase64: f.dataBase64 } : {})
  }))
}
