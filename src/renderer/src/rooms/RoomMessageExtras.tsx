import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { UserAttachmentItem } from '@/components/chat/MediaPreview'
import { cn } from '@/lib/cn'
import type { RoomMessage } from './model'
import { QUICK_REACTIONS, toggleRoomReaction } from './roomReactions'

/** GOXF: files sent with a human message — pictures, video, audio and other files, as in a one-to-one bubble. */
export function RoomAttachments({ files }: { files: NonNullable<RoomMessage['attachments']> }) {
  const tiles = files.filter((f) => f.mimeType.startsWith('image/') && f.dataBase64).length > 1
  return (
    <div className="flex max-w-[76%] flex-wrap justify-end gap-1.5">
      {files.map((file) => <UserAttachmentItem key={file.id} file={file} tile={tiles && file.mimeType.startsWith('image/')} />)}
    </div>
  )
}

/** The reactions on a message; click one to take it off. */
export function RoomReactionPills({ roomId, message, align }: { roomId: string; message: RoomMessage; align: 'start' | 'end' }) {
  useDesktopLocale()
  if (!message.reactions?.length) return null
  return (
    <div className={cn('flex flex-wrap gap-1 px-1', align === 'end' ? 'justify-end' : 'justify-start')}>
      {message.reactions.map((emoji) => (
        <button
          key={emoji}
          type="button"
          title={desktopCopy("取消回应 {0}", "Remove reaction {0}", [emoji])}
          onClick={() => toggleRoomReaction(roomId, message.id, emoji)}
          className="rounded-full bg-accent-50 px-1.5 py-0.5 text-[12px] ring-1 ring-accent-200 hover:bg-accent-100"
        >
          {emoji}
        </button>
      ))}
    </div>
  )
}

/** The three quick reactions in a message's hover row (like a Grok bubble's). */
export function RoomReactButtons({ roomId, message }: { roomId: string; message: RoomMessage }) {
  useDesktopLocale()
  return (
    <span className="inline-flex items-center gap-0.5">
      {QUICK_REACTIONS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => toggleRoomReaction(roomId, message.id, emoji)}
          title={desktopCopy("回应 {0}", "React {0}", [emoji])}
          className={cn('rounded-full px-1 py-0.5 text-[11px] hover:bg-hover', message.reactions?.includes(emoji) && 'bg-accent-50 ring-1 ring-accent-200')}
        >
          {emoji}
        </button>
      ))}
    </span>
  )
}
