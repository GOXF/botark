import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileText, Film, Image as ImageIcon, Music, ZoomIn } from 'lucide-react'
import type { GoxfDownloadEvent } from '@shared/goxfDownload'
import { isCdpFilePath } from '@shared/cdpFallback'
import { ImageLightbox, ImageOverlayButton, LIGHTBOX_ATTR } from './ImageLightbox'
import { isSameMediaPart, mediaPartIdentity, preferredMediaPath } from '@shared/mediaIdentity'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { t } from '@/lib/i18n'
import { useBotStore } from '@/store/botStore'
import type { ChatMediaPart, ChatMessage } from '@/types'
import type { NativeDocumentTarget } from './NativeDocumentDialog'
import { TypedFileCard, type TypedFileCardProps } from './TypedFileCard'
import { fileKind } from './fileKind'

type MediaScope = Pick<NativeDocumentTarget, 'agentId' | 'sessionId'>

function isHttp(path: string): boolean {
  return /^https?:\/\//i.test(path)
}

function looksLikeImage(part: ChatMediaPart): boolean {
  if (part.kind === 'image') return true
  const mime = (part.mimeType || '').toLowerCase()
  if (mime.startsWith('image/')) return true
  if (/^data:image\//i.test(part.path || '')) return true
  return /\.(png|jpe?g|gif|webp|svg|avif|bmp)(?:[?#].*)?$/i.test(part.path || part.name || '')
}

function looksLikeAudio(part: ChatMediaPart): boolean {
  const mime = (part.mimeType || '').toLowerCase()
  if (mime.startsWith('audio/')) return true
  if (/^data:audio\//i.test(part.path || '')) return true
  return /\.(mp3|m4a|aac|wav|ogg|oga|flac)(?:[?#].*)?$/i.test(part.path || part.name || '')
}

function looksLikeVideo(part: ChatMediaPart): boolean {
  const mime = (part.mimeType || '').toLowerCase()
  if (mime.startsWith('video/')) return true
  if (/^data:video\//i.test(part.path || '')) return true
  return /\.(mp4|m4v|webm|mov|mkv|avi)(?:[?#].*)?$/i.test(part.path || part.name || '')
}

function isHarkMedia(accountId: string | undefined, path: string): boolean {
  return (
    (Boolean(accountId) && useBotStore.getState().accounts[accountId!]?.platformId === 'hark') ||
    /^(harkatt|harkfile):\/\//i.test(path) ||
    /hark\.com|hark\.ai/i.test(path)
  )
}

function isMuseMedia(accountId: string | undefined, path: string): boolean {
  const trimmed = path.trim()
  if (!trimmed || /^data:/i.test(trimmed)) return false
  const owner = accountId ? useBotStore.getState().accounts[accountId]?.platformId : undefined
  if (owner) return owner === 'meta-muse'
  return /^\/?(?:fs\/raw\/)?workspace\//i.test(trimmed) ||
    /^muse-artifact:\/\//i.test(trimmed) ||
    /^https?:\/\/(?:[^/]*\.)?muse\.ai\//i.test(trimmed)
}

function isDotMedia(accountId: string | undefined, path: string): boolean {
  const trimmed = path.trim()
  if (!trimmed || /^data:/i.test(trimmed)) return false
  if (/^(CalpicoFile_|file_|libfile_|sediment:\/\/|dotfile:\/\/|dotatt:\/\/)/i.test(trimmed)) return true
  if (/^https?:\/\/(?:[^/]*\.)?chatgpt\.com\/backend-api\//i.test(trimmed)) return true
  if (accountId && useBotStore.getState().accounts[accountId]?.platformId === 'dot') return true
  return false
}

function isGrokMedia(accountId: string | undefined, path: string): boolean {
  const trimmed = path.trim()
  if (!trimmed || /^data:/i.test(trimmed)) return false
  if (/^(grokatt|grokstore):\/\//i.test(trimmed)) return true
  if (accountId && useBotStore.getState().accounts[accountId]?.platformId === 'grok') return true
  return false
}

function isCueMedia(accountId: string | undefined, path: string): boolean {
  const trimmed = path.trim()
  if (!trimmed || /^data:/i.test(trimmed)) return false
  if (/^https?:\/\/(?:[^/]*\.)?(?:cue\.im|manus\.im|manus\.ai|manuscdn\.com)\//i.test(trimmed)) {
    return true
  }
  if (accountId && useBotStore.getState().accounts[accountId]?.platformId === 'cue') return true
  return false
}

function isMuseAuthHttpUrl(path: string): boolean {
  return /^https?:\/\/(?:[^/]*\.)?muse\.ai\//i.test(path.trim())
}

export function isGeminiWebMediaHost(path: string): boolean {
  try {
    const url = new URL(path.trim())
    if (url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase()
    return ['googleusercontent.com', 'ggpht.com', 'gstatic.com', 'storage.googleapis.com']
      .some((domain) => host === domain || host.endsWith(`.${domain}`))
  } catch {
    return false
  }
}

function isGeminiWebMedia(accountId: string | undefined, path: string): boolean {
  const trimmed = path.trim()
  if (!trimmed || /^data:/i.test(trimmed)) return false
  if (isGeminiWebMediaHost(trimmed)) return true
  if (accountId && useBotStore.getState().accounts[accountId]?.platformId === 'gemini-web') return true
  return false
}

export function needsAuthProxyHttpUrl(path: string): boolean {
  const trimmed = path.trim()
  return (
    /^https?:\/\/(?:[^/]*\.)?muse\.ai\//i.test(trimmed) ||
    /^https?:\/\/app\.hark\.com\/api\//i.test(trimmed) ||
    /^https?:\/\/(?:[^/]*\.)?chatgpt\.com\/backend-api\//i.test(trimmed) ||
    /^https?:\/\/(?:[^/]*\.)?(?:cue\.im|api\.manus\.im|api\.manus\.ai)\//i.test(trimmed) ||
    isGeminiWebMediaHost(trimmed)
  )
}

/** The system picks the app by extension, so make sure the temp file has one. */
function withExtension(name: string, mimeType?: string): string {
  if (/\.[a-z0-9]{1,8}$/i.test(name)) return name
  const mime = (mimeType || '').toLowerCase()
  const ext = mime.includes('html') ? 'html' : mime === 'application/pdf' ? 'pdf' : mime.includes('markdown') ? 'md' : mime.startsWith('text/') ? 'txt' : ''
  return ext ? `${name}.${ext}` : name
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64)
  const bytes = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
  return bytes
}

const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/flac': '.flac',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'text/plain': '.txt',
  'text/markdown': '.md',
  'text/csv': '.csv',
  'text/html': '.html',
  'application/json': '.json',
  'application/pdf': '.pdf',
  'application/zip': '.zip'
}

const WINDOWS_RESERVED_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i
const MAX_STEM_UTF8_BYTES = 200
const MAX_FILENAME_UTF8_BYTES = 255

function utf8ByteLength(value: string): number {
  let bytes = 0
  for (const char of value) {
    const cp = char.codePointAt(0)!
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4
  }
  return bytes
}

function truncateUtf8Bytes(value: string, maxBytes: number): string {
  let bytes = 0
  let out = ''
  for (const char of value) {
    const cp = char.codePointAt(0)!
    const next = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4
    if (bytes + next > maxBytes) break
    out += char
    bytes += next
  }
  return out
}

function mediaPathBasename(path: string): string | undefined {
  if (!path || isHttp(path) || /^data:/i.test(path)) return undefined
  return path.split(/[?#]/, 1)[0]!.split('/').pop() || undefined
}

export function sanitizeMediaFilename(filename?: string, mimeType?: string, fallback = 'media'): string {
  const raw = (filename || '').trim()
  const baseOnly = raw.split(/[/\\]/).pop() || fallback
  let candidate = baseOnly
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, '_')
    .replace(/\.\.+/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
  if (!candidate) candidate = fallback
  if (WINDOWS_RESERVED_NAME.test(candidate)) candidate = `_${candidate}`
  let dotIdx = candidate.lastIndexOf('.')
  let hasExt = dotIdx > 0 && dotIdx < candidate.length - 1 && candidate.length - dotIdx <= 11
  if (!hasExt) {
    const mime = (mimeType || '').split(';', 1)[0]!.trim().toLowerCase()
    const ext = MIME_EXTENSIONS[mime]
    if (ext) {
      candidate = `${candidate}${ext}`
      dotIdx = candidate.lastIndexOf('.')
      hasExt = true
    }
  }
  if (utf8ByteLength(candidate) > MAX_FILENAME_UTF8_BYTES || utf8ByteLength(hasExt ? candidate.slice(0, dotIdx) : candidate) > MAX_STEM_UTF8_BYTES) {
    const ext = hasExt ? candidate.slice(dotIdx) : ''
    const stem = hasExt ? candidate.slice(0, dotIdx) : candidate
    const stemBudget = Math.max(1, Math.min(MAX_STEM_UTF8_BYTES, MAX_FILENAME_UTF8_BYTES - utf8ByteLength(ext)))
    const trimmedStem = truncateUtf8Bytes(stem, stemBudget).replace(/[.\s]+$/g, '') || fallback
    candidate = `${trimmedStem}${ext}`
  }
  return candidate
}

const textEncoder = new TextEncoder()

function isHexDigit(code: number): boolean {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102)
}

function decodePercentOctets(payload: string): Uint8Array<ArrayBuffer> {
  if (!payload.includes('%')) return textEncoder.encode(payload)
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let total = 0
  let rawStart = 0
  let i = 0
  while (i < payload.length) {
    if (
      payload.charCodeAt(i) === 37 &&
      i + 2 < payload.length &&
      isHexDigit(payload.charCodeAt(i + 1)) &&
      isHexDigit(payload.charCodeAt(i + 2))
    ) {
      if (i > rawStart) {
        const chunk = textEncoder.encode(payload.slice(rawStart, i))
        chunks.push(chunk)
        total += chunk.length
      }
      const octet = new Uint8Array(new ArrayBuffer(1))
      octet[0] = parseInt(payload.slice(i + 1, i + 3), 16)
      chunks.push(octet)
      total += 1
      i += 3
      rawStart = i
    } else {
      i += 1
    }
  }
  if (rawStart < payload.length) {
    const chunk = textEncoder.encode(payload.slice(rawStart))
    chunks.push(chunk)
    total += chunk.length
  }
  const out = new Uint8Array(new ArrayBuffer(total))
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

function bytesToBinaryString(bytes: Uint8Array<ArrayBuffer>): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return bin
}

function bytesToBase64(bytes: Uint8Array<ArrayBuffer>): string {
  return btoa(bytesToBinaryString(bytes))
}

function parseDataUrl(
  src: string,
  fallbackMime?: string
): { bytes: Uint8Array<ArrayBuffer>; dataBase64: string; mimeType: string } | null {
  if (!/^data:/i.test(src)) return null
  const comma = src.indexOf(',')
  if (comma < 0) return null
  const header = src.slice(5, comma)
  const mimeType = (header.split(';')[0]?.trim() || fallbackMime || 'application/octet-stream').toLowerCase()
  const payload = src.slice(comma + 1)
  if (/;base64(?:;|$)/i.test(header)) {
    const rawBase64 = payload.includes('%') ? bytesToBinaryString(decodePercentOctets(payload)) : payload
    const dataBase64 = rawBase64.replace(/[\t\n\f\r ]+/g, '')
    try {
      return { bytes: base64ToBytes(dataBase64), dataBase64, mimeType }
    } catch {
      return null
    }
  }
  const bytes = decodePercentOctets(payload)
  return { bytes, dataBase64: bytesToBase64(bytes), mimeType }
}

export function saveDataOrUrlToDisk(src: string, filename: string, mimeType?: string): void {
  if (/^data:/i.test(src)) {
    const parsed = parseDataUrl(src, mimeType)
    if (!parsed) return
    const blob = new Blob([parsed.bytes], { type: parsed.mimeType })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = sanitizeMediaFilename(filename, parsed.mimeType)
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    return
  }
  const a = document.createElement('a')
  a.href = src
  a.download = sanitizeMediaFilename(filename, mimeType)
  if (isHttp(src)) {
    a.target = '_blank'
    a.rel = 'noreferrer'
  }
  a.click()
}

function sniffImageMimeFromBase64(b64: string): string | undefined {
  if (b64.startsWith('iVBORw0KGgo')) return 'image/png'
  if (b64.startsWith('/9j/')) return 'image/jpeg'
  if (b64.startsWith('UklGR')) return 'image/webp'
  if (b64.startsWith('R0lGOD')) return 'image/gif'
  if (b64.startsWith('PHN2Zy') || b64.startsWith('PD94bW')) return 'image/svg+xml'
  return undefined
}

function stripInlineCodeSpans(line: string): string {
  if (!line.includes('`')) return line
  const runs: Array<{ start: number; end: number; length: number }> = []
  const indicesByLength = new Map<number, number[]>()
  let pos = 0
  while (pos < line.length) {
    if (line[pos] !== '`') {
      pos += 1
      continue
    }
    let end = pos + 1
    while (line[end] === '`') end += 1
    const length = end - pos
    const list = indicesByLength.get(length)
    if (list) list.push(runs.length)
    else indicesByLength.set(length, [runs.length])
    runs.push({ start: pos, end, length })
    pos = end
  }

  const cursorByLength = new Map<number, number>()
  let result = ''
  let sliceCursor = 0
  for (let i = 0; i < runs.length; i += 1) {
    const open = runs[i]!
    const list = indicesByLength.get(open.length)!
    let cursor = cursorByLength.get(open.length) ?? 0
    while (cursor < list.length && list[cursor]! <= i) cursor += 1
    cursorByLength.set(open.length, cursor)
    if (cursor >= list.length) continue
    const close = runs[list[cursor]!]!
    result += line.slice(sliceCursor, open.start)
    sliceCursor = close.end
    i = list[cursor]!
  }
  return sliceCursor === 0 ? line : result + line.slice(sliceCursor)
}

function stripMarkdownCode(text: string): string {
  if (!text.includes('`') && !text.includes('~')) return text
  const lines = text.split('\n')
  const kept: string[] = []
  let fence: { char: string; length: number } | null = null
  for (const rawLine of lines) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (fence) {
      const closing = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line)
      if (closing && closing[1]![0] === fence.char && closing[1]!.length >= fence.length) fence = null
      kept.push('')
      continue
    }
    const opening = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line)
    if (opening && (opening[1]![0] === '~' || !opening[2]!.includes('`'))) {
      fence = { char: opening[1]![0]!, length: opening[1]!.length }
      kept.push('')
      continue
    }
    kept.push(stripInlineCodeSpans(line))
  }
  return kept.join('\n')
}

function extractWorkspaceMarkdownImages(text: string): ChatMediaPart[] {
  if (!text || !text.includes('![')) return []
  const prose = stripMarkdownCode(text)
  if (!prose.includes('![')) return []
  const out: ChatMediaPart[] = []
  const seen = new Set<string>()
  const re = /!\[([^\]]*)\]\(([^)]+)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(prose)) !== null) {
    const alt = m[1]?.trim() || undefined
    const raw = m[2]?.trim() || ''
    if (!raw || /^data:image\//i.test(raw)) continue
    if (/^https?:\/\//i.test(raw) && !isMuseAuthHttpUrl(raw)) continue
    if (
      !/^\/?(?:fs\/raw\/)?workspace\//i.test(raw) &&
      !isMuseAuthHttpUrl(raw) &&
      !/\.(png|jpe?g|gif|webp|svg)(?:[?#].*)?$/i.test(raw)
    ) {
      continue
    }
    const normalized = isMuseAuthHttpUrl(raw)
      ? raw
      : raw.replace(/^\/?fs\/raw\//i, '').replace(/^\/+/, '')
    if (!normalized || seen.has(normalized)) continue
    seen.add(normalized)
    const isAudioVideo =
      looksLikeAudio({ kind: 'file', path: normalized }) || looksLikeVideo({ kind: 'file', path: normalized })
    out.push({
      kind: isAudioVideo ? 'file' : 'image',
      path: normalized,
      name: alt || normalized.split('/').pop()?.split('?')[0] || normalized
    })
  }
  return out
}

export function getMessageMedia({ role, media, text, attachments }: Pick<ChatMessage, 'role' | 'media' | 'text' | 'attachments'>): ChatMediaPart[] {
  // GOXF: a user message shows Hark's copy of its pictures only when the local attachments are gone (history reload).
  if (role === 'user') return attachments?.length ? [] : media ?? []
  const out: ChatMediaPart[] = []
  const candidates = [...(media ?? []), ...extractWorkspaceMarkdownImages(text)]
  for (const part of candidates) {
    const idx = out.findIndex((existing) => isSameMediaPart(existing, part))
    if (idx < 0) {
      out.push(part)
      continue
    }
    const cur = out[idx]!
    const isAudioVideo = looksLikeAudio(cur) || looksLikeVideo(cur)
    out[idx] = {
      ...cur,
      kind: isAudioVideo ? 'file' : cur.kind === 'image' || part.kind === 'image' ? 'image' : cur.kind,
      path: preferredMediaPath(cur.path, part.path || cur.path),
      name: cur.name || part.name,
      imageId: cur.imageId || part.imageId,
      mimeType: cur.mimeType || part.mimeType
    }
  }
  return out
}

/**
 * Upstream #169 layout (grid of two, shrink-wrapped cards). Kept for callers and tests; the chat itself
 * renders GOXF's layout (equal-height picture tiles that wrap, own pictures on the right) in MediaPreview.
 */
export function mediaPreviewLayout(parts: ChatMediaPart[]): {
  allImages: boolean
  listClassName: string
  itemClassName: (part: ChatMediaPart) => string
} {
  const allImages = parts.length >= 2 && parts.every((p) => looksLikeImage(p))
  return {
    allImages,
    listClassName: cn(
      'mb-1.5 w-fit max-w-[78%] gap-1.5',
      allImages ? 'grid grid-cols-2' : 'flex flex-col items-start'
    ),
    itemClassName: (part) =>
      cn(
        'max-w-full overflow-hidden rounded-xl border border-line bg-surface shadow-soft',
        looksLikeImage(part) ? 'w-fit justify-self-start' : 'w-full min-w-[min(100%,260px)]'
      )
  }
}

async function downloadHarkMedia(accountId: string, part: ChatMediaPart) {
  const bridge = getBridge()?.hark
  if (!bridge?.rpc) throw new Error('Hark download unavailable')
  const cleanRef = part.path.trim().replace(/^(harkatt|harkfile):\/\//i, '')
  const result = await bridge.rpc({
    accountId,
    op: 'downloadArtifact',
    url: /^https?:\/\//i.test(cleanRef) ? cleanRef : undefined,
    fileId: !/^https?:\/\//i.test(cleanRef) ? cleanRef : undefined,
    name: part.name
  })
  if (!result.ok) throw new Error(result.message || `Hark download failed (${result.status})`)
  if (!result.data || typeof result.data !== 'object') throw new Error('Hark download returned no data')
  return result.data as { dataBase64: string; mimeType: string; filename?: string }
}

async function downloadDotMedia(accountId: string, part: ChatMediaPart) {
  const bridge = getBridge()?.dot
  if (!bridge?.rpc) throw new Error('Dot download unavailable')
  const rawPath = part.path.trim()
  const isHttpUrl = /^https?:\/\//i.test(rawPath)
  const result = await bridge.rpc({
    accountId,
    op: 'downloadFile',
    url: isHttpUrl ? rawPath : undefined,
    fileId: (!isHttpUrl ? rawPath.replace(/^(sediment|dotfile|dotatt):\/\//i, '') : part.imageId) || undefined,
    name: part.name
  })
  if (!result.ok) throw new Error(result.message || `Dot download failed (${result.status})`)
  if (!result.data || typeof result.data !== 'object') throw new Error('Dot download returned no data')
  const d = result.data as { dataBase64: string; mimeType: string; filename?: string; name?: string }
  return { dataBase64: d.dataBase64, mimeType: d.mimeType, filename: d.filename || d.name }
}

async function downloadGrokMedia(accountId: string, part: ChatMediaPart, scope?: MediaScope) {
  const grok = getBridge()?.grok
  if (!grok?.rpc) throw new Error('Grok download unavailable')
  const storeState = useBotStore.getState()
  const ownerBot =
    storeState.bots.find(
      (b) => b.platformId === 'grok' && b.accountIds.includes(accountId) && b.selectedAgentId
    ) ?? storeState.bots.find((b) => b.accountIds.includes(accountId))
  const dl = await grok.rpc({
    accountId,
    op: 'downloadAttachment',
    agentId: scope?.agentId ?? ownerBot?.selectedAgentId,
    sessionId: scope?.sessionId,
    path: part.path,
    name: part.name
  })
  if (!dl.ok || !dl.data || typeof dl.data !== 'object') {
    throw new Error(dl.ok ? 'Grok download returned no data' : dl.message || 'Grok download failed')
  }
  const d = dl.data as { dataBase64: string; mimeType: string; filename?: string }
  if (!d.dataBase64) throw new Error('Grok download returned empty data')
  return d
}

async function downloadCueMedia(accountId: string, part: ChatMediaPart) {
  const bridge = getBridge()?.cue
  if (!bridge?.rpc) throw new Error('Cue download unavailable')
  const dl = await bridge.rpc({
    accountId,
    op: 'downloadMedia',
    url: part.path,
    name: part.name
  })
  if (!dl.ok || !dl.data || typeof dl.data !== 'object') {
    throw new Error(!dl.ok ? dl.message : 'Cue media download failed')
  }
  const d = dl.data as { dataBase64?: string; mimeType?: string; filename?: string }
  if (!d.dataBase64) throw new Error('Empty Cue media payload')
  return {
    dataBase64: d.dataBase64,
    mimeType: d.mimeType || part.mimeType || 'application/octet-stream',
    filename: d.filename || part.name
  }
}

async function downloadGeminiWebMedia(accountId: string, part: ChatMediaPart) {
  const bridge = getBridge()?.geminiWeb
  if (!bridge?.rpc) throw new Error('Gemini Web media download unavailable')
  const result = await bridge.rpc({
    accountId,
    action: 'fetchMedia',
    url: part.path.trim(),
    name: part.name
  })
  if (!result.ok) throw new Error(result.message || `Gemini Web media download failed (${result.status})`)
  if (!result.data || typeof result.data !== 'object') throw new Error('Gemini Web media returned no data')
  const d = result.data as { dataBase64?: string; mimeType?: string; filename?: string }
  if (!d.dataBase64) throw new Error('Empty Gemini Web media payload')
  return {
    dataBase64: d.dataBase64,
    mimeType: d.mimeType || part.mimeType || 'application/octet-stream',
    filename: d.filename || part.name
  }
}

export async function fetchPlatformMediaBytes(
  accountId: string,
  part: ChatMediaPart,
  scope?: MediaScope
): Promise<{ dataBase64: string; mimeType: string; filename?: string } | null> {
  const rawPath = (part.path || '').trim()
  if (/^data:/i.test(rawPath)) {
    const parsed = parseDataUrl(rawPath, part.mimeType)
    if (!parsed) return null
    return { dataBase64: parsed.dataBase64, mimeType: parsed.mimeType, filename: part.name }
  }
  // GOXF GX-021: a file the web fallback (CDP) saved locally.
  if (isCdpFilePath(rawPath)) {
    const got = await getBridge()?.goxfCdp?.readFile(rawPath)
    return got ? { dataBase64: got.dataBase64, mimeType: got.mimeType || part.mimeType || 'application/octet-stream', filename: part.name || got.name } : null
  }
  if (isMuseMedia(accountId, rawPath)) {
    const muse = getBridge()?.muse
    if (muse?.previewWorkspaceFile) {
      const preview = await muse.previewWorkspaceFile(accountId, rawPath, {
        artifactId: part.imageId,
        name: part.name,
        sessionId: scope?.sessionId
      })
      return { dataBase64: preview.dataBase64, mimeType: preview.mimeType, filename: part.name }
    }
  }
  if (isHarkMedia(accountId, rawPath)) {
    return downloadHarkMedia(accountId, part)
  }
  if (isDotMedia(accountId, rawPath)) {
    return downloadDotMedia(accountId, part)
  }
  if (isGrokMedia(accountId, rawPath)) {
    return downloadGrokMedia(accountId, part, scope)
  }
  if (isCueMedia(accountId, rawPath)) {
    return downloadCueMedia(accountId, part)
  }
  if (isGeminiWebMedia(accountId, rawPath)) {
    return downloadGeminiWebMedia(accountId, part)
  }
  return null
}


/** GOXF: several pictures share one row at an equal height, each as wide as its shape allows; a very wide shot fits whole on a tint. */
const TILE_H = 130
function tileWidth(aspect?: number): number {
  return aspect ? Math.round(Math.max(90, Math.min(280, aspect * TILE_H))) : TILE_H
}
function tileImgClass(aspect?: number): string {
  return aspect && aspect > 2.2 ? 'max-h-full max-w-full object-contain' : 'size-full object-cover'
}

export function WorkspaceImage({
  part,
  accountId,
  mine,
  tile,
  scope
}: {
  part: ChatMediaPart
  accountId?: string
  /** User's own picture: same size cap as a local attachment. */
  mine?: boolean
  /** One of several pictures: an equal-height tile, clickable anywhere. */
  tile?: boolean
  scope?: MediaScope
}) {
  useDesktopLocale()
  const { path, name, mimeType, imageId, kind: mediaKind } = part
  const agentId = scope?.agentId
  const sessionId = scope?.sessionId
  const initialDirectSrc =
    /^data:image\//i.test(path) || (isHttp(path) && !needsAuthProxyHttpUrl(path))
      ? path
      : null
  const [src, setSrc] = useState<string | null>(initialDirectSrc)
  const [failed, setFailed] = useState(false)
  const [triedProxy, setTriedProxy] = useState(false)
  const [retryNonce, setRetryNonce] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    const nextDirect =
      /^data:image\//i.test(path) || (isHttp(path) && !needsAuthProxyHttpUrl(path))
        ? path
        : null
    setSrc(nextDirect)
    setFailed(false)
    setTriedProxy(false)
  }, [path])

  useEffect(() => {
    if (src || failed || !accountId) return
    let cancelled = false
    const media: ChatMediaPart = { path, name, mimeType, imageId, kind: mediaKind }
    void (async () => {
      try {
        const fetched = await fetchPlatformMediaBytes(accountId, media, { agentId, sessionId })
        if (cancelled) return
        if (!fetched?.dataBase64) {
          setFailed(true)
          return
        }
        const mime =
          (fetched.mimeType && fetched.mimeType.toLowerCase().startsWith('image/')
            ? fetched.mimeType
            : undefined) ||
          sniffImageMimeFromBase64(fetched.dataBase64) ||
          (mimeType?.toLowerCase().startsWith('image/') ? mimeType : undefined) ||
          (looksLikeImage(media) ? 'image/png' : '')
        if (!mime) {
          setFailed(true)
          return
        }
        setSrc(`data:${mime};base64,${fetched.dataBase64}`)
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [accountId, path, name, mimeType, imageId, mediaKind, agentId, sessionId, src, failed, retryNonce])

  const [fitWidth, setFitWidth] = useState<number | null>(null)
  const [aspect, setAspect] = useState<number>()
  const filename = part.name || mediaPathBasename(part.path) || 'image.png'

  if (src) {
    return (
      <>
        <div className="group/img relative w-fit max-w-full bg-sunken/30">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className={tile ? 'flex cursor-zoom-in items-center justify-center' : 'block w-fit max-w-full cursor-zoom-in text-left'}
            style={tile ? { width: tileWidth(aspect), height: TILE_H } : undefined}
            title={desktopCopy("点击放大查看", "Click to zoom in")}
          >
            <img
              src={src}
              alt={part.name || part.path}
              {...{ [LIGHTBOX_ATTR]: filename }}
              className={tile ? tileImgClass(aspect) : cn(mine ? 'max-h-56 max-w-64' : 'max-h-72 max-w-full', 'mx-auto block object-contain')}
              // Give the image its scaled width up front, so a fit-content card hugs it
              // instead of reserving the natural width (blank strip beside wide-ish shots).
              style={!tile && fitWidth ? { width: fitWidth } : undefined}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                if (w && h) setFitWidth(Math.round(Math.min(w, (w * (mine ? 224 : 288)) / h)))
                if (w && h) setAspect(w / h)
              }}
              onError={() => {
                if (isHttp(src) && !triedProxy && accountId) {
                  setTriedProxy(true)
                  setSrc(null)
                } else {
                  setSrc(null)
                  setFailed(true)
                }
              }}
            />
          </button>
          <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity group-hover/img:opacity-100">
            <ImageOverlayButton label={desktopCopy("放大查看", "Zoom In")} onClick={() => setLightboxOpen(true)}>
              <ZoomIn />
            </ImageOverlayButton>
            <ImageOverlayButton label={desktopCopy("保存图片", "Save Picture")} onClick={() => saveDataOrUrlToDisk(src, filename, part.mimeType)}>
              <Download />
            </ImageOverlayButton>
          </div>
        </div>
        {lightboxOpen && (
          <ImageLightbox
            src={src}
            alt={part.name || part.path}
            filename={filename}
            onSave={() => saveDataOrUrlToDisk(src, filename, part.mimeType)}
            onClose={() => setLightboxOpen(false)}
          />
        )}
      </>
    )
  }
  return (
    <div className="flex min-w-[220px] items-center gap-2 px-2.5 py-2 text-[12px]">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-50 text-accent-600">
        <ImageIcon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block max-w-56 truncate font-medium text-ink">{part.name || part.path}</span>
        <span className="block truncate text-caption text-ink-muted" title={part.path}>
          {failed ? t('Preview unavailable') : t('Loading preview…')}
        </span>
      </span>
      {failed && accountId && (
        <button
          type="button"
          onClick={() => {
            setFailed(false)
            setTriedProxy(false)
            setRetryNonce((n) => n + 1)
          }}
          className="shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] font-medium text-accent-600 hover:bg-active"
        >{desktopCopy("重试", "Try again")}</button>
      )}
    </div>
  )
}

function WorkspaceAV({
  part,
  accountId,
  scope,
  kind
}: {
  part: ChatMediaPart
  accountId?: string
  scope?: MediaScope
  kind: 'audio' | 'video'
}) {
  useDesktopLocale()
  const { path, name, mimeType, imageId, kind: mediaKind } = part
  const agentId = scope?.agentId
  const sessionId = scope?.sessionId
  const directSrc = /^data:(?:audio|video)\//i.test(path) || (isHttp(path) && !needsAuthProxyHttpUrl(path)) ? path : null
  const [retryNonce, setRetryNonce] = useState(0)
  const source = useMemo(() => ({
    accountId, part: { path, name, mimeType, imageId, kind: mediaKind }, kind, scope: { agentId, sessionId }, retryNonce
  }), [accountId, path, name, mimeType, imageId, mediaKind, kind, agentId, sessionId, retryNonce])
  const [proxySrc, setProxySrc] = useState<{ source: typeof source; url: string }>()
  const [failedSource, setFailedSource] = useState<typeof source>()
  const [proxySource, setProxySource] = useState<typeof source>()
  const useProxy = !directSrc || proxySource === source
  const failed = failedSource === source || (useProxy && !accountId)
  const src = failed ? null : useProxy
    ? (proxySrc?.source === source ? proxySrc.url : null)
    : directSrc

  useEffect(() => {
    const { accountId: owner, part: media, kind: mediaType } = source
    if (!useProxy || !owner) return
    let cancelled = false
    let objectUrl: string | null = null
    void (async () => {
      try {
        const fetched = await fetchPlatformMediaBytes(owner, media, source.scope)
        if (cancelled) return
        if (!fetched?.dataBase64) {
          setFailedSource(source)
          return
        }
        const mt = (fetched.mimeType || media.mimeType || '').toLowerCase()
        const fallbackMime = mediaType === 'audio' ? 'audio/mpeg' : 'video/mp4'
        const effectiveMime = mt.startsWith(`${mediaType}/`) ? mt : fallbackMime
        const blob = new Blob([base64ToBytes(fetched.dataBase64)], { type: effectiveMime })
        objectUrl = URL.createObjectURL(blob)
        setProxySrc({ source, url: objectUrl })
      } catch {
        if (!cancelled) setFailedSource(source)
      }
    })()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [source, useProxy])

  const filename =
    part.name ||
    mediaPathBasename(part.path) ||
    (kind === 'audio' ? 'audio.mp3' : 'video.mp4')

  const handleMediaError = () => {
    if (src && isHttp(src) && !useProxy && accountId) {
      setProxySource(source)
    } else {
      setFailedSource(source)
    }
  }

  if (src) {
    return (
      <div className="px-2.5 py-2">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-medium text-ink">
            {kind === 'video' ? (
              <Film className="size-3.5 shrink-0 text-accent-600" aria-hidden />
            ) : (
              <Music className="size-3.5 shrink-0 text-accent-600" aria-hidden />
            )}
            <span className="max-w-56 truncate">{filename}</span>
          </span>
          <button
            type="button"
            onClick={() => saveDataOrUrlToDisk(src, filename, part.mimeType)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hover px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:bg-active hover:text-ink"
            title={desktopCopy("下载保存", "Save download")}
          >
            <Download className="size-3" />{desktopCopy(" 保存", " Save")}</button>
        </div>
        {kind === 'audio' ? (
          <audio controls preload="metadata" src={src} onError={handleMediaError} className="w-full max-w-md" />
        ) : (
          <video
            controls
            playsInline
            preload="metadata"
            src={src}
            onError={handleMediaError}
            className="max-h-72 w-full max-w-md rounded-lg bg-black"
          />
        )}
      </div>
    )
  }
  return (
    <div className="flex items-center gap-2 px-2.5 py-2 text-[12px]">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-50 text-accent-600">
        {kind === 'video' ? <Film className="size-4" aria-hidden /> : <Music className="size-4" aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block max-w-56 truncate font-medium text-ink">{filename}</span>
        <span className="block truncate text-caption text-ink-muted" title={part.path}>
          {failed ? t('Preview unavailable') : t('Loading preview…')}
        </span>
      </span>
      {failed && accountId && (
        <button
          type="button"
          onClick={() => setRetryNonce((n) => n + 1)}
          className="shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] font-medium text-accent-600 hover:bg-active"
        >{desktopCopy("重试", "Try again")}</button>
      )}
    </div>
  )
}

const TEXT_PREVIEW_EXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|log|py|ts|tsx|js|jsx|sh|sql|yaml|yml|toml|xml|html?|css)(?:[?#].*)?$/i
const BINARY_FILE_EXT = /\.(zip|tar|gz|7z|rar|pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|webp|mp3|wav|mp4|mov|webm|exe|dmg|bin)(?:[?#].*)?$/i

export function shouldAutoPreviewFile(part: ChatMediaPart): boolean {
  const mime = (part.mimeType || '').toLowerCase()
  if (mime.startsWith('text/') || /json|xml|javascript|yaml/.test(mime)) return true
  const target = `${part.name || ''} ${part.path || ''}`
  if (TEXT_PREVIEW_EXT.test(target)) return true
  if (BINARY_FILE_EXT.test(target)) return false
  return /^muse-artifact:\/\//i.test(part.path || '') && !/\.[a-z0-9]{2,5}$/i.test(part.name || '')
}

export function isMuseArtifactRef(path: string): boolean {
  return /^muse-artifact:\/\//i.test(path.trim())
}

function decodeUtf8Snippet(dataBase64: string, maxChars = 1200): { text: string; truncated: boolean } {
  const bytes = base64ToBytes(dataBase64)
  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  const lines = decoded.split(/\r?\n/)
  const head = lines.slice(0, 5).join('\n')
  const truncated = lines.length > 5 || head.length > maxChars
  return { text: head.slice(0, maxChars), truncated }
}

/**
 * GOXF file card (TypedFileCard: kind, progress, system open, full screen) with upstream #172/#190's
 * short text preview of small text artifacts underneath.
 */
function WorkspaceFileCard({
  part,
  accountId,
  scope,
  card
}: {
  part: ChatMediaPart
  accountId?: string
  scope?: MediaScope
  card: TypedFileCardProps
}) {
  useDesktopLocale()
  const { path, name, mimeType, imageId, kind: mediaKind } = part
  const agentId = scope?.agentId
  const sessionId = scope?.sessionId
  const [snippet, setSnippet] = useState<{ text: string; truncated: boolean } | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [retryNonce, setRetryNonce] = useState(0)
  const autoPreview = shouldAutoPreviewFile(part)

  useEffect(() => {
    setSnippet(null)
    setPreviewError(null)
    if (!autoPreview || !accountId) return
    let cancelled = false
    const media: ChatMediaPart = { path, name, mimeType, imageId, kind: mediaKind }
    void (async () => {
      try {
        const fetched = await fetchPlatformMediaBytes(accountId, media, { agentId, sessionId })
        if (cancelled) return
        if (fetched?.dataBase64) {
          const mime = (fetched.mimeType || mimeType || '').toLowerCase()
          if (!mime || mime.startsWith('text/') || /json|xml|javascript|yaml|markdown|csv/.test(mime) || TEXT_PREVIEW_EXT.test(name || path)) {
            const next = decodeUtf8Snippet(fetched.dataBase64)
            if (next.text.trim()) setSnippet(next)
          }
        }
      } catch (error) {
        if (!cancelled) setPreviewError(error instanceof Error ? error.message : String(error))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [accountId, path, name, mimeType, imageId, mediaKind, agentId, sessionId, autoPreview, retryNonce])

  const openSnippet = card.info.fullscreen ? card.onFullscreen : card.onPreview
  return (
    <div className="flex w-full flex-col">
      <TypedFileCard {...card} />
      {snippet && (
        <pre
          onClick={openSnippet}
          className="mx-2.5 mb-2.5 max-h-32 cursor-pointer overflow-hidden rounded-lg bg-sunken/60 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-secondary"
        >
          {snippet.text}{snippet.truncated ? '\n…' : ''}
        </pre>
      )}
      {previewError && !snippet && (
        <div className="mx-2.5 mb-2 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span className="min-w-0 truncate" title={desktopNotice(previewError)}>
            {desktopNotice(previewError)}
          </span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="shrink-0 rounded-full px-1.5 font-medium text-accent-600 hover:bg-hover"
          >{desktopCopy("重试", "Try again")}</button>
        </div>
      )}
    </div>
  )
}

export const MediaPreview = memo(function MediaPreview({
  parts,
  accountId,
  scope,
  onOpenDoc,
  mine
}: {
  parts: ChatMediaPart[]
  accountId?: string
  scope?: MediaScope
  onOpenDoc?: (target: NativeDocumentTarget) => void
  mine?: boolean
}) {
  useDesktopLocale()
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null)
  const [openingKey, setOpeningKey] = useState<string | null>(null)
  const inFlightDownloadsRef = useRef<Set<string>>(new Set())
  const [downloadError, setDownloadError] = useState<string | null>(null)
  // GOXF: http(s) files stream to Downloads in main with progress + size, instead of base64 over IPC.
  const [progress, setProgress] = useState<Record<string, GoxfDownloadEvent>>({})
  const downloads = getBridge()?.goxfDownloads
  useEffect(() => downloads?.onEvent((e) => setProgress((prev) => (e.id in prev ? { ...prev, [e.id]: e } : prev))), [downloads])
  if (!parts.length) return null

  const handleDirectDownload = async (part: ChatMediaPart) => {
    const key = mediaPartIdentity(part)
    // Upstream #196: one download per file at a time (double clicks, re-renders).
    if (inFlightDownloadsRef.current.has(key)) return
    const rawUrl = (part.path || '').trim()
    // Muse's own signed links go through its workspace download (upstream #172) instead.
    if (downloads && /^https?:\/\//i.test(rawUrl) && !/^https?:\/\/(?:[^/]*\.)?muse\.ai\//i.test(rawUrl)) {
      inFlightDownloadsRef.current.add(key)
      setDownloadError(null)
      setProgress((prev) => ({ ...prev, [key]: { id: key, received: 0, total: 0, state: 'progress' } }))
      try {
        const res = await downloads.start({ id: key, url: rawUrl, filename: part.name ? sanitizeMediaFilename(part.name, part.mimeType) : undefined })
        if (!res.ok && res.error !== 'cancelled') setDownloadError(res.error || 'Download failed')
      } finally {
        inFlightDownloadsRef.current.delete(key)
      }
      return
    }
    if (!accountId) return
    inFlightDownloadsRef.current.add(key)
    setDownloadingKey(key)
    setDownloadError(null)
    try {
      const rawPath = (part.path || '').trim()
      const isHttpUrl = /^https?:\/\//i.test(rawPath)
      const muse = getBridge()?.muse
      if (isMuseMedia(accountId, rawPath) && muse?.downloadWorkspaceFile) {
        await muse.downloadWorkspaceFile(accountId, {
          path: rawPath,
          artifactId: part.imageId,
          name: part.name,
          mimeType: part.mimeType,
          sessionId: scope?.sessionId
        })
        return
      }
      const fetched = await fetchPlatformMediaBytes(accountId, part, scope)

      const dataBase64 = fetched?.dataBase64 || ''
      const mimeType = fetched?.mimeType || part.mimeType || 'application/octet-stream'
      const filename = sanitizeMediaFilename(
        fetched?.filename || part.name || mediaPathBasename(rawPath),
        mimeType,
        'attachment'
      )

      if (dataBase64) {
        const blob = new Blob([base64ToBytes(dataBase64)], { type: mimeType })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
      } else if (isHttpUrl) {
        window.open(rawPath, '_blank', 'noopener,noreferrer')
      } else {
        throw new Error('Download unavailable')
      }
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : String(error))
    } finally {
      inFlightDownloadsRef.current.delete(key)
      setDownloadingKey(null)
    }
  }

  // GOXF: HTML goes to the default browser, everything else to its registered app.
  const handleSystemOpen = async (part: ChatMediaPart) => {
    const key = mediaPartIdentity(part)
    const opener = getBridge()?.goxfOpenFile
    if (!opener) return
    setOpeningKey(key)
    setDownloadError(null)
    try {
      const rawPath = (part.path || '').trim()
      const fetched = accountId ? await fetchPlatformMediaBytes(accountId, part, scope) : null
      const res = fetched?.dataBase64
        ? await opener.open({ name: withExtension(fetched.filename || part.name || rawPath.split('/').pop() || 'file', fetched.mimeType || part.mimeType), dataBase64: fetched.dataBase64 })
        : isHttp(rawPath) && !needsAuthProxyHttpUrl(rawPath)
          ? await opener.open({ url: rawPath })
          : { ok: false, error: desktopCopy('这个文件没法交给系统打开，请先下载', 'This file cannot be opened directly; download it first') }
      if (!res.ok) setDownloadError(res.error || 'Open failed')
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : String(error))
    } finally {
      setOpeningKey(null)
    }
  }

  const allImages = parts.length >= 2 && parts.every((p) => looksLikeImage(p))

  return (
    <>
      <ul
        className={cn(
          'mb-1.5 max-w-[78%] gap-1.5',
          allImages ? cn('flex flex-wrap', mine && 'justify-end') : 'flex w-full max-w-[560px] flex-col'
        )}
        aria-label={t('Media')}
      >
      {parts.map((part) => {
        const isHttpUrl = isHttp(part.path)
        const key = mediaPartIdentity(part)
        const openPart = (fullscreen: boolean) => {
          if (!accountId || !onOpenDoc) return
          const title = part.name ||
            (!isHttpUrl && !isMuseArtifactRef(part.path) ? part.path.split('/').pop() : undefined) ||
            desktopCopy("对话产物", "Conversation artifact")
          onOpenDoc({
            accountId,
            title,
            path: part.path,
            artifactId: part.imageId,
            mimeType: part.mimeType,
            agentId: scope?.agentId,
            sessionId: scope?.sessionId,
            fullscreen
          })
        }
        return (
          <li
            key={key}
            className={cn(
              'overflow-hidden border border-line bg-surface shadow-soft',
              looksLikeImage(part) || looksLikeAudio(part) || looksLikeVideo(part) ? 'rounded-xl' : 'rounded-2xl',
              // A lone image hugs its own width instead of stretching the card (blank strip on the right).
              !allImages && looksLikeImage(part) && 'w-fit max-w-full self-start'
            )}
          >
            {looksLikeImage(part) ? (
              <WorkspaceImage part={part} accountId={accountId} mine={mine} tile={allImages} scope={scope} />
            ) : looksLikeAudio(part) ? (
              <WorkspaceAV part={part} accountId={accountId} scope={scope} kind="audio" />
            ) : looksLikeVideo(part) ? (
              <WorkspaceAV part={part} accountId={accountId} scope={scope} kind="video" />
            ) : (
              <WorkspaceFileCard
                part={part}
                accountId={accountId}
                scope={scope}
                card={{
                  name: part.name ||
                    (!isHttpUrl && !isMuseArtifactRef(part.path) ? mediaPathBasename(part.path) : undefined) ||
                    (isMuseArtifactRef(part.path) ? desktopCopy('对话产物', 'Conversation artifact') : part.path),
                  info: fileKind(part.name || part.path, part.mimeType),
                  progress: progress[key],
                  downloading: downloadingKey === key,
                  opening: openingKey === key,
                  onPreview: () => openPart(false),
                  onFullscreen: () => openPart(true),
                  onSystemOpen: () => void handleSystemOpen(part),
                  onDownload: () => void handleDirectDownload(part),
                  onCancel: () => void downloads?.cancel(key),
                  onReveal: (path) => void downloads?.reveal(path)
                }}
              />
            )}
          </li>
        )
      })}
      </ul>
      {downloadError && <p role="alert" className="mb-1.5 max-w-[78%] text-[12px] text-status-error-ink">{desktopNotice(downloadError)}</p>}
    </>
  )
})

/** GOXF fork name, used by group chat (RoomView). */
export const MediaParts = MediaPreview

export const UserAttachmentItem = memo(function UserAttachmentItem({
  file,
  tile
}: {
  file: NonNullable<ChatMessage['attachments']>[number]
  /** One of several pictures: an equal-height tile, clickable anywhere. */
  tile?: boolean
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [aspect, setAspect] = useState<number>()
  const [avUrl, setAvUrl] = useState<string | null>(null)
  const isImage = file.mimeType.startsWith('image/') && Boolean(file.dataBase64)
  const isVideo = file.mimeType.startsWith('video/') && Boolean(file.dataBase64)
  const isAudio = file.mimeType.startsWith('audio/') && Boolean(file.dataBase64)

  useEffect(() => {
    if ((!isVideo && !isAudio) || !file.dataBase64) {
      setAvUrl(null)
      return
    }
    const blob = new Blob([base64ToBytes(file.dataBase64)], { type: file.mimeType })
    const url = URL.createObjectURL(blob)
    setAvUrl(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [file.dataBase64, file.mimeType, isVideo, isAudio])

  if (isImage && file.dataBase64) {
    const dataSrc = `data:${file.mimeType};base64,${file.dataBase64}`
    return (
      <>
        <li className="overflow-hidden rounded-xl border border-line bg-surface shadow-soft">
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className={tile ? 'flex cursor-zoom-in items-center justify-center bg-sunken/30' : 'block cursor-zoom-in'}
            style={tile ? { width: tileWidth(aspect), height: TILE_H } : undefined}
            title={file.name}
          >
            <img src={dataSrc} alt={file.name} {...{ [LIGHTBOX_ATTR]: file.name }}
              className={tile ? tileImgClass(aspect) : 'max-h-56 max-w-64 object-contain'}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                if (w && h) setAspect(w / h)
              }} />
          </button>
        </li>
        {lightboxOpen && (
          <ImageLightbox
            src={dataSrc}
            alt={file.name}
            filename={file.name}
            onSave={() => saveDataOrUrlToDisk(dataSrc, file.name, file.mimeType)}
            onClose={() => setLightboxOpen(false)}
          />
        )}
      </>
    )
  }

  if ((isVideo || isAudio) && avUrl) {
    return (
      <li className="overflow-hidden rounded-xl border border-line bg-surface px-2.5 py-2 shadow-soft">
        <p className="mb-1 max-w-56 truncate text-[12px] font-medium text-ink">{file.name}</p>
        {isVideo ? (
          <video controls playsInline preload="metadata" src={avUrl} className="max-h-56 w-full max-w-sm rounded-lg bg-black" />
        ) : (
          <audio controls preload="metadata" src={avUrl} className="w-64 max-w-full" />
        )}
      </li>
    )
  }

  return (
    <li className="flex items-center gap-2 rounded-xl border border-line bg-surface py-1.5 pr-3 pl-2 shadow-soft">
      <span className="grid size-7 place-items-center rounded-lg bg-accent-50 text-accent-600">
        {file.mimeType.startsWith('image/') ? (
          <ImageIcon className="size-4" aria-hidden />
        ) : file.mimeType.startsWith('video/') ? (
          <Film className="size-4" aria-hidden />
        ) : file.mimeType.startsWith('audio/') ? (
          <Music className="size-4" aria-hidden />
        ) : (
          <FileText className="size-4" aria-hidden />
        )}
      </span>
      <span className="min-w-0">
        <span className="block max-w-48 truncate text-ui font-medium">{file.name}</span>
        <span className="block text-caption text-ink-muted">{formatBytes(file.size)}</span>
      </span>
    </li>
  )
})
