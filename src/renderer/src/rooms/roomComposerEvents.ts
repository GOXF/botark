import { stripFinalPrefix, type RoomMessage, type RoomReference } from './model'
import { recallRoomMessage } from './roomStore'

/**
 * GOXF: how the rest of the group chat talks to RoomComposer (its own file since
 * the RoomView split). The older append/restore events keep their names.
 */
export const ROOM_APPEND_DRAFT = 'botark:room-append-draft'
export const ROOM_RESTORE_DRAFT = 'botark:room-restore-draft'
export const ROOM_INSERT_MENTION = 'botark:room-insert-mention'
export const ROOM_SET_DRAFT = 'botark:room-set-draft'
export const ROOM_APPEND_FILE = 'botark:room-append-file'
export const ROOM_OPEN_SHARE = 'botark:room-open-share'

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }))

export const insertRoomMention = (roomId: string, name: string) => emit(ROOM_INSERT_MENTION, { roomId, name })
export const setRoomDraft = (roomId: string, text: string) => emit(ROOM_SET_DRAFT, { roomId, text })
export const appendRoomReference = (roomId: string, reference: RoomReference) => emit(ROOM_APPEND_DRAFT, { roomId, reference })
export const appendRoomFile = (roomId: string, file: File) => emit(ROOM_APPEND_FILE, { roomId, file })
export const openRoomShare = (roomId: string, messageId?: string) => emit(ROOM_OPEN_SHARE, { roomId, messageId })

/** Listen for one room's composer event; returns the unsubscribe. */
export function onRoomEvent<T>(name: string, roomId: string, handle: (detail: T) => void): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<T & { roomId: string }>).detail
    if (detail && detail.roomId === roomId) handle(detail)
  }
  window.addEventListener(name, listener)
  return () => window.removeEventListener(name, listener)
}

/** GOXF 引用图片: turn a picture's address (data:, blob:, http) into a file for the composer. */
export async function imageFile(src: string, name = 'image.png'): Promise<File> {
  const blob = await (await fetch(src)).blob()
  const ext = blob.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png'
  const filename = /\.[a-z0-9]+$/i.test(name) ? name : `${name}.${ext}`
  return new File([blob], filename, { type: blob.type || 'image/png' })
}

/** Unsent references per group chat; text and files live in the shared composer drafts. */
const references = new Map<string, RoomReference[]>()
export const roomReferenceDraft = (roomId: string) => references.get(roomId) ?? []
export const saveRoomReferenceDraft = (roomId: string, list: RoomReference[]) => {
  if (list.length) references.set(roomId, list)
  else references.delete(roomId)
}

/** GOXF 引用: the message goes into the composer as quoted material. */
export function quoteRoomMessage(roomId: string, message: RoomMessage) {
  const text = stripFinalPrefix(message.text).trim() || (message.media ?? []).map((part) => part.name ?? part.path).join('\n')
  const excerpt = text.replace(/\s+/g, ' ').slice(0, 40)
  appendRoomReference(roomId, { label: `引用 ${message.author}：${excerpt}${text.length > 40 ? '…' : ''}`, text, ...(message.authorBotId ? { fromBotId: message.authorBotId } : {}) })
}

/** GOXF 引用图片: the picture goes into the composer as an attachment, with a line saying whose it was. */
export async function quoteRoomImage(roomId: string, message: RoomMessage, src: string, name?: string) {
  try {
    appendRoomFile(roomId, await imageFile(src, name || 'image'))
    appendRoomReference(roomId, { label: `引用 ${message.author} 的图片`, text: `[图片: ${name || 'image'}]（来自 ${message.author}）` })
  } catch {
    appendRoomReference(roomId, { label: `引用 ${message.author} 的图片`, text: src.startsWith('data:') ? `[图片]（来自 ${message.author}）` : src })
  }
}

/** GOXF 撤回: stop the round, take the message out, and put its text back in the composer. */
export function recallToComposer(roomId: string, messageId: string) {
  const taken = recallRoomMessage(roomId, messageId)
  if (taken) window.dispatchEvent(new CustomEvent(ROOM_RESTORE_DRAFT, { detail: { roomId, message: taken } }))
}
