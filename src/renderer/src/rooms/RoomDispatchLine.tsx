import { ChevronRight, Route } from 'lucide-react'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'
import type { CollabRoom } from './model'
import { resolveSeatIds } from './roomCoordinator'
import { dispatchLine } from './roomDispatch'

/** GOXF #68: the faint 「现在怎么派人」 line under a group chat's title bar; a click opens 群设置 · 编排. */
export function RoomDispatchLine({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  const bots = useBotStore((s) => s.bots)
  const infoOpen = useBotStore((s) => s.infoPanelOpen)
  const toggleInfoPanel = useBotStore((s) => s.toggleInfoPanel)
  const globalCoordinator = usePrefsStore((s) => s.roomCoordinatorId)
  const globalBackup = usePrefsStore((s) => s.roomBackupCoordinatorId)
  const ids = resolveSeatIds({ coordinatorId: globalCoordinator, backupId: globalBackup }, room, (id) => bots.some((b) => b.id === id))
  const name = (id?: string) => {
    if (!id) return undefined
    const bot = bots.find((b) => b.id === id)
    return room.members.find((m) => m.botId === id)?.name ?? (bot?.name.trim() || id)
  }
  const line = dispatchLine(room, { coordinator: name(ids.coordinatorId), backup: name(ids.backupId) })
  const text = line.parts.join(' · ')
  return (
    <div className="flex justify-center px-4 pt-0.5">
      <button type="button" onClick={() => { if (!infoOpen) toggleInfoPanel() }}
        title={desktopCopy('打开群设置 · 编排', 'Open group settings')}
        className="press group flex max-w-full min-w-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] text-ink-muted hover:bg-hover hover:text-ink-secondary">
        <Route className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{text}</span>
        {line.note && <span className="shrink-0 text-ink-faint">· {line.note}</span>}
        <ChevronRight className="size-3 shrink-0 opacity-0 group-hover:opacity-100" aria-hidden />
      </button>
    </div>
  )
}
