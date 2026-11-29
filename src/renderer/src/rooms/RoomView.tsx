import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { RoomLiveBubble } from './RoomLiveBubble'
import { useRoomLive } from './roomLive'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import {
  ChevronRight,
  Pin,
  PinOff
} from 'lucide-react'
import { TranscriptSearchBar, TranscriptSearchButton } from '@/components/chat/TranscriptSearchBar'
import { revealTranscriptRow } from '@/lib/transcriptFocus'
import { focusRoomMessage, ROOM_FOCUS_EVENT, takeRoomMessageFocus } from './roomFocus'
import { HarkBrowserCard } from '@/components/hark/HarkBrowserCard'
import { PaneHeader } from '@/components/layout/PaneHeader'
import {
  ArkComposeNewSvg,
  ArkDrawerToggleSvg,
  ArkExportDocSvg,
  ArkSlackWeaveSvg
} from '@/components/ui/ArkGlyphs'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { shortcutLabel } from '@/lib/shortcuts'
import { useBotStore } from '@/store/botStore'
import { usePanes } from '@/store/paneStore'
import { VIEW_TRACK, ViewTab } from '@/components/workspace/ViewTab'
import { RoomAvatarCluster } from './RoomAvatarCluster'
import { exportRoomJsonFile, exportRoomMarkdownFile, NEW_ROOM_ID } from './roomExport'
import {
  roomSlackDestination,
  stopRoom,
  togglePinRoom,
  useRooms
} from './roomStore'
import { markHandoffRead, takePendingFocus } from './handoff'
import { HandoffBreadcrumb } from './HandoffViews'

import { CreateRoom, ROOM_SCENARIOS } from './RoomCreate'
import { RoomTranscript } from './RoomTranscript'
import { RoomComposer } from './RoomComposer'
import { RoomShareDialog } from './RoomShareDialog'
import { insertRoomMention, openRoomShare, setRoomDraft } from './roomComposerEvents'

export { NEW_ROOM_ID, PinnedRoomsList, RoomList } from './RoomSidebarList'

export function RoomView({ id }: { id: string }) {
  useDesktopLocale()
  const t = useT()
  const room = useRooms((s) => s.rooms.find((r) => r.id === id))
  const speaker = useRooms((s) => s.speakers[id])
  const liveTools = useRooms((s) => s.liveTools[id])
  const progress = useRooms((s) => s.turnProgress[id])
  const liveLine = useRoomLive((s) => s.live[id]?.line)
  const error = useRooms((s) => s.errors[id])
  const audience = useRooms((s) => s.externalAudiences[id])

  const bots = useBotStore((s) => s.bots)
  const infoOpen = useBotStore((s) => s.infoPanelOpen)
  const toggleInfoPanel = useBotStore((s) => s.toggleInfoPanel)
  const selectBot = useBotStore((s) => s.selectBot)

  const transcriptRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)

  useLayoutEffect(() => {
    followLatest.current = true
    const receiveFocus = () => {
      const messageId = takeRoomMessageFocus(id)
      if (!messageId) return
      const row = transcriptRef.current?.querySelector<HTMLElement>(`[data-room-message-id="${CSS.escape(messageId)}"]`)
      if (row) {
        followLatest.current = false
        revealTranscriptRow(row)
      }
    }
    receiveFocus()
    window.addEventListener(ROOM_FOCUS_EVENT, receiveFocus)
    return () => window.removeEventListener(ROOM_FOCUS_EVENT, receiveFocus)
  }, [id])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const transcript = transcriptRef.current
      if (transcript && followLatest.current) transcript.scrollTop = transcript.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [id, room?.messages.length, speaker])

  const insertMention = useCallback((memberName: string) => insertRoomMention(id, memberName), [id])

  const exportMessage = useCallback((messageId: string) => {
    const current = useRooms.getState().rooms.find((r) => r.id === id)
    if (current) exportRoomMarkdownFile(current, messageId)
  }, [id])

  useEffect(() => {
    if (room?.handoffUnread) markHandoffRead(id)
  }, [id, room?.handoffUnread])

  useEffect(() => {
    const messageId = takePendingFocus(id)
    if (!messageId) return
    const el = transcriptRef.current?.querySelector<HTMLElement>(`[data-room-message="${CSS.escape(messageId)}"]`)
    el?.scrollIntoView({ block: 'center' })
    el?.animate([{ backgroundColor: 'var(--color-accent-50)' }, { backgroundColor: 'transparent' }], { duration: 1600 })
  }, [id])

  if (!room) return <CreateRoom />

  const speakingMember = speaker ? room.members.find((m) => m.name === speaker) : undefined
  const speakingBot = speakingMember
    ? bots.find((b) => b.id === speakingMember.botId)
    : undefined
  const slackDestination = roomSlackDestination(room)
  const slackLabel = (slackDestination?.channel ?? room.slackChannel ?? audience?.replace(/^Slack\s+/, ''))?.trim()

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Quiet Grok Bot 3-Zone Header */}
      <PaneHeader className="gap-3 pr-3">
        <div className="no-drag flex min-w-0 flex-1 items-center gap-2">
          {speaker ? (
            <span
              role="status"
              className="hidden min-w-0 truncate text-[12px] shimmer-text sm:inline"
            >
              {progress ? `${progress.turn}/${progress.limit} · ` : ''}@{speaker}{liveLine ? ` · ${liveLine}` : desktopCopy(" 思考中…", " Thinking…")}</span>
          ) : slackLabel ? (
            <span
              title={desktopCopy("已映射 Slack {0}", "Linked Slack: {0}", [(slackLabel)])}
              className="hidden max-w-36 items-center gap-1 truncate rounded-full bg-hover px-2.5 py-1 text-[11.5px] text-ink-secondary lg:inline-flex"
            >
              <ArkSlackWeaveSvg className="size-3 text-accent-600" />
              <span className="truncate">{slackLabel}</span>
            </span>
          ) : (
            <HandoffBreadcrumb room={room} />
          )}
        </div>

        {/* Center capsule · 任务 (one row, like the merged chat header) */}
        <div role="tablist" aria-label="页面" className={cn(VIEW_TRACK, 'max-w-[50%]')}>
          <button
            type="button"
            data-capsule
            onClick={toggleInfoPanel}
            aria-expanded={infoOpen}
            title={`${room.title} · ${room.members.map((m) => m.name).join(' · ')}`}
            className={cn(
              'no-drag group press flex h-10 max-w-[420px] min-w-0 items-center gap-2 rounded-full pr-3.5 pl-2',
              'border-[0.5px] border-line-strong bg-main shadow-float hover:bg-surface'
            )}
          >
            <RoomAvatarCluster
              members={room.members}
              speakingName={speaker}
              size="xs"
              ringClassName="ring-main"
            />
            <h1 className="min-w-0 truncate text-[14px] leading-[18px] font-medium text-ink">
              {room.title}
            </h1>
            <ChevronRight
              aria-hidden
              className={cn(
                '-ml-2 size-4 w-0 shrink-0 -translate-x-1.5 text-ink-muted opacity-0 blur-[3px]',
                'transition-[width,margin,opacity,filter,translate] duration-[290ms] ease-spring-tap',
                'group-hover:ml-0 group-hover:w-4 group-hover:translate-x-0 group-hover:opacity-100 group-hover:blur-none'
              )}
            />
          </button>
          <ViewTab label="任务" selected={false} onClick={() => usePanes.getState().setView('board')} />
        </div>

        {/* Quiet Icon-Only Right Actions */}
        <div className="no-drag flex min-w-0 flex-1 items-center justify-end gap-1">
          <TranscriptSearchButton />
          {room.messages.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <IconButton label={t('Export conversation')}><ArkExportDocSvg /></IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onSelect={() => exportRoomMarkdownFile(room)}>{t('Download Markdown (.md)')}</MenuItem>
                <MenuItem onSelect={() => exportRoomJsonFile(room)}>{t('Download JSON (.json)')}</MenuItem>
                <MenuSeparator />
                <MenuItem onSelect={() => openRoomShare(id)}>{desktopCopy("生成分享页…", "Create share page…")}</MenuItem>
              </MenuContent>
            </Menu>
          )}
          <IconButton
            label={t(room.pinned ? 'Unpin from sidebar' : 'Pin to sidebar')}
            active={room.pinned === true}
            onClick={() => togglePinRoom(room.id)}
          >
            {room.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          </IconButton>
          <IconButton label={desktopCopy("新建群聊", "New group chat")} onClick={() => selectBot(NEW_ROOM_ID)}>
            <ArkComposeNewSvg />
          </IconButton>
          <IconButton
            label={infoOpen ? desktopCopy("收起详情", "Collapse Details") : desktopCopy("打开详情", "Open Details")}
            shortcut={shortcutLabel('I')}
            active={infoOpen}
            onClick={toggleInfoPanel}
          >
            <ArkDrawerToggleSvg active={infoOpen} />
          </IconButton>
        </div>
      </PaneHeader>

      <TranscriptSearchBar conversationId={id} messages={room.messages} focusMessage={focusRoomMessage} />
      {error && (
        <div className="mx-auto mt-2 flex max-w-[780px] flex-wrap items-center gap-2 px-4">
          <p role="alert" className="text-[12.5px] text-status-error">
            {desktopNotice(error)}
          </p>
          {!room.coordinatorId && room.mode === 'manual' &&
            room.members.map((m) => (
              <button
                key={m.botId}
                type="button"
                onClick={() => insertMention(m.name)}
                className="press rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-ink-secondary hover:bg-hover hover:text-ink"
              >
                @{m.name}
              </button>
            ))}
        </div>
      )}

      {/* Main Timeline or Quiet Empty Stage */}
      {room.messages.length === 0 && !speaker ? (
        <div className="flex min-h-0 flex-1 animate-veil-in flex-col items-center justify-center gap-5 px-8 pb-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <RoomAvatarCluster members={room.members} size="lg" ringClassName="ring-main" />
            <h2 className="text-[17px] leading-6 font-medium tracking-tight text-ink">
              {room.title}
            </h2>
          </div>

          <div className="flex max-w-xl flex-wrap justify-center gap-2">
            {ROOM_SCENARIOS.map((sc) => (
              <Button
                key={sc.id}
                size="sm"
                onClick={() => {
                  const lead = room.members[0]?.name
                  setRoomDraft(id, lead ? `@${lead} ${sc.prompt}` : sc.prompt)
                }}
                className="h-8 text-[13px] font-normal"
              >
                {sc.label}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div ref={transcriptRef} onScroll={(event) => {
          const view = event.currentTarget
          followLatest.current = view.scrollHeight - view.scrollTop - view.clientHeight < 120
        }} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-5">
            <RoomTranscript
              roomId={room.id}
              members={room.members}
              messages={room.messages}
              finalId={room.finalId}
              onMentionReply={insertMention}
              onExport={exportMessage}
            />

            {speaker && (
              <RoomLiveBubble roomId={id} speaker={speaker} member={speakingMember} bot={speakingBot}
                tools={liveTools} onStop={() => stopRoom(id)} />
            )}

            {/* GOXF: a Hark member's browser shows here too, as in its own chat. */}
            {room.members.filter((m) => m.platform === 'hark' && m.sessionId).map((m) => (
              <div key={JSON.stringify([m.accountId, m.sessionId])} className="mx-auto w-full max-w-[780px]">
                <HarkBrowserCard accountId={m.accountId} sessionId={m.sessionId} />
              </div>
            ))}
          </div>
        </div>
      )}

      <RoomComposer key={id} room={room} speaker={speaker} audience={audience} />
      <RoomShareDialog room={room} />
    </div>
  )
}
