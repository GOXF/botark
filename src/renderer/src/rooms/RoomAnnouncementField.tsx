import { useEffect, useId, useState } from 'react'
import type { CollabRoom } from './model'
import { ANNOUNCEMENT_CHARS } from './roomPrompt'
import { setRoomAnnouncement } from './roomStore'

/** GOXF 群公告: one plain multi-line field; saved on blur and shared in every member's prompt. */
export function RoomAnnouncementField({ room }: { room: Pick<CollabRoom, 'id' | 'announcement'> }) {
  const id = useId()
  const [draft, setDraft] = useState(room.announcement ?? '')
  useEffect(() => setDraft(room.announcement ?? ''), [room.id, room.announcement])
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[12px] text-ink-secondary">群公告</label>
      <textarea
        id={id}
        data-testid="room-announcement"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => setRoomAnnouncement(room.id, draft)}
        placeholder="每位成员都会看到，例如：先只打 Windows 包"
        rows={3}
        maxLength={ANNOUNCEMENT_CHARS}
        className="w-full resize-y rounded-lg border border-line bg-surface p-2 text-[12px] text-ink outline-none focus:border-accent-600"
      />
    </div>
  )
}
