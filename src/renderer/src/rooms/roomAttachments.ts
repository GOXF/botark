import type { AttachmentMeta, PlatformId } from '@adapters/types'
import type { RoomMember } from './model'

/**
 * GOXF: which attachments each platform's adapter actually delivers.
 * Read from the adapters / main clients (2026-11-29):
 * - Muse, Dot, Hark, Grok, Cue upload any file.
 * - Gemini takes pictures, audio, plain text and PDF (geminiClient rejects the rest).
 * - Hermes and DS Bot only send pictures; other files arrive as a file name.
 * - Antigravity sends text only.
 */
export type AttachmentSupport = 'any' | 'images' | 'gemini' | 'none'

const SUPPORT: Record<PlatformId, AttachmentSupport> = {
  'meta-muse': 'any',
  dot: 'any',
  hark: 'any',
  grok: 'any',
  cue: 'any',
  gemini: 'gemini',
  // Upstream Gemini Web: text only in a group for now.
  'gemini-web': 'none',
  hermes: 'images',
  'ds-bot': 'images',
  antigravity: 'none',
  // GOXF 外部成员: text only; files reach it by name in the prompt.
  external: 'none',
  // Upstream Orca bots stay 1-1 (supportsCollabRooms); nothing to attach in a group.
  orca: 'none'
}

export function attachmentSupport(platform: PlatformId): AttachmentSupport {
  return SUPPORT[platform] ?? 'images'
}

export const isImageFile = (file: Pick<AttachmentMeta, 'mimeType'>) => file.mimeType.startsWith('image/')

export function platformAccepts(platform: PlatformId, file: Pick<AttachmentMeta, 'mimeType'>): boolean {
  switch (attachmentSupport(platform)) {
    case 'any':
      return true
    case 'images':
      return isImageFile(file)
    case 'gemini':
      return /^(image\/|audio\/|text\/plain$|application\/pdf$)/.test(file.mimeType)
    default:
      return false
  }
}

/** The attachments a member's platform will take; the rest reach it by name in the prompt. */
export function sendableAttachments(platform: PlatformId, files: AttachmentMeta[] | undefined): AttachmentMeta[] {
  return (files ?? []).filter((file) => Boolean(file.dataBase64) && platformAccepts(platform, file))
}

export interface AttachmentWarning {
  member: string
  files: string[]
}

/** Members that would only get the names of some of these files. */
export function attachmentWarnings(
  members: ReadonlyArray<Pick<RoomMember, 'name' | 'platform'>>,
  files: ReadonlyArray<Pick<AttachmentMeta, 'name' | 'mimeType'>>
): AttachmentWarning[] {
  if (!files.length) return []
  return members.flatMap((member) => {
    const refused = files.filter((file) => !platformAccepts(member.platform, file)).map((file) => file.name)
    return refused.length ? [{ member: member.name, files: refused }] : []
  })
}

/** How an attachment is named in the text a member reads. */
export function attachmentLabel(file: Pick<AttachmentMeta, 'name' | 'mimeType'>): string {
  return isImageFile(file) ? `[图片: ${file.name}]` : `[文件: ${file.name}]`
}

/** Default text for a message that only carries attachments. */
export function attachmentOnlyText(files: ReadonlyArray<Pick<AttachmentMeta, 'mimeType'>>): string {
  return files.every(isImageFile) ? '请看图片。' : '请看附件。'
}
