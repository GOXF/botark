import { useMemo } from 'react'
import { UsersRound } from 'lucide-react'
import { usePeerRoomPrefs } from '@/components/peers/peerRoomPrefs'
import { PeerRoomSidebarItem } from '@/rooms/PeerRoomSidebarItem'
import { useT } from '@/lib/i18n'
import { usePeerSyncState } from '@/services/peerSyncBridge'
import { usePeerSelection } from '@/services/peerSelection'
import { useBotStore } from '@/store/botStore'

function openNewPeerRoom() {
  useBotStore.setState({
    selectedBotId: null,
    infoPanelOpen: false,
    settingsOpen: false,
    canvasOpen: false,
    liveRunsOpen: false,
    webSessionOpen: false,
    webSessionTargetUrl: null
  })
  usePeerSelection.getState().setCreatingRoom(true)
}

/**
 * GOXF 协作 scope: PeerSync group rooms (across desktops), drawn with upstream's shared row
 * (#265 PeerRoomSidebarItem). Upstream lists them inside the bot sections; GOXF keeps 会话 for
 * conversations and puts every group, local or PeerSync, under 协作.
 */
export function PeerRoomsSection({ compact = false }: { compact?: boolean }) {
  const tr = useT()
  const state = usePeerSyncState()
  const pinnedMap = usePeerRoomPrefs((s) => s.pinned)
  const rooms = useMemo(() => state?.rooms ?? [], [state])
  const ordered = useMemo(() => {
    const pinned = rooms.filter((room) => pinnedMap[room.roomId] === true)
    const rest = rooms.filter((room) => pinnedMap[room.roomId] !== true)
    return {
      visible: [...pinned, ...rest.filter((room) => !room.archived)],
      archived: rest.filter((room) => room.archived)
    }
  }, [rooms, pinnedMap])
  // No PeerSync on this build/session: nothing to show.
  if (!state) return null
  const transcript = (roomId: string) => state.roomTranscripts?.[roomId]

  if (compact) {
    return (
      <div className="mt-1 flex w-full shrink-0 flex-col items-center gap-1">
        {ordered.visible.map((room) => (
          <PeerRoomSidebarItem key={`peer:${room.roomId}`} room={room} transcript={transcript(room.roomId)} layout="collapsed" />
        ))}
        <button
          type="button"
          title={tr('New room')}
          aria-label={tr('New room')}
          onClick={openNewPeerRoom}
          className="no-drag press-icon grid size-9 place-items-center rounded-full text-ink-secondary hover:bg-hover hover:text-ink"
        >
          <UsersRound className="size-4" />
        </button>
      </div>
    )
  }

  return (
    <section className="mt-2 flex shrink-0 flex-col">
      <div className="flex items-center justify-between px-2 pb-1">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{tr('Group rooms')}</h2>
        <button
          type="button"
          className="no-drag press inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:bg-hover"
          onClick={openNewPeerRoom}
        >
          <UsersRound className="size-3" aria-hidden />
          {tr('New room')}
        </button>
      </div>
      <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
        {ordered.visible.length === 0 && ordered.archived.length === 0 && (
          <li className="px-2 py-1 text-[12px] text-ink-muted">{tr('No group rooms yet')}</li>
        )}
        {ordered.visible.map((room) => (
          <li key={`peer:${room.roomId}`}>
            <PeerRoomSidebarItem room={room} transcript={transcript(room.roomId)} layout="expanded" />
          </li>
        ))}
        {ordered.archived.length > 0 && (
          <>
            <li aria-hidden className="px-2 pt-1.5 pb-0.5 text-[11px] font-medium tracking-wide text-ink-muted uppercase">
              {tr('Archived')}
            </li>
            {ordered.archived.map((room) => (
              <li key={`peer-archived:${room.roomId}`}>
                <PeerRoomSidebarItem room={room} transcript={transcript(room.roomId)} layout="expanded" />
              </li>
            ))}
          </>
        )}
      </ul>
    </section>
  )
}
