import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { roomDisplayTitle } from './roomTitle'
import { NewTopicButton, RoomContextFlash } from './RoomContextUi'
import { RoomTurnLive } from './RoomParallelLive'
import { RoomMemberStreams } from './RoomMemberStreams'
import { useRoomLive } from './roomLive'
import { livePhrase } from './roomReading'
import { RoomReadingLayout } from './RoomReadingPane'
import { RoomJumpToLatest, RoomLoadEarlier } from './RoomScrollControls'
import { useRoomScroll } from './useRoomScroll'
import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  BellRing,
  ChevronRight,
  Pin,
  PinOff
} from 'lucide-react'
import { TranscriptSearchBar, TranscriptSearchButton } from '@/components/chat/TranscriptSearchBar'
import { focusRoomMessage } from './roomFocus'
import { RoomMemberDock } from './RoomMemberDock'
import { RoomOutboxPanel } from '@/components/outbox/OutboxPanel'
import { PaneHeader } from '@/components/layout/PaneHeader'
import {
  ArkComposeNewSvg,
  ArkDrawerToggleSvg,
  ArkSlackWeaveSvg
} from '@/components/ui/ArkGlyphs'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { MenuItem } from '@/components/ui/Menu'
import { TranscriptExportMenu } from '@/components/chat/TranscriptExportMenu'
import { buildRoomTranscript } from '@/lib/conversationExport'
import { cn } from '@/lib/cn'
import { useLocale, useT } from '@/lib/i18n'
import { shortcutLabel } from '@/lib/shortcuts'
import { useBotStore } from '@/store/botStore'
import { usePanes } from '@/store/paneStore'
import { VIEW_TRACK, ViewTab } from '@/components/workspace/ViewTab'
import { selectIsWatched, useWatchStore } from '@/store/watchStore'
import { toggleRoomWatch } from '@/services/turnWatch'
import { RoomAvatarCluster } from './RoomAvatarCluster'
import { RoomBranchBanner, SendConclusionDialog } from './RoomBranchControls'
import { canBranchRoom } from './roomBranch'
import { RoomGoalStrip } from './RoomGoalStrip'
import { RoomDispatchLine } from './RoomDispatchLine'
import { exportRoomMarkdownFile, NEW_ROOM_ID } from './roomExport'
// Upstream #339: relay loop-prevention caps (GOXF: only enforced once the room turns them on).
import { resolveRoomRelayCaps, type RoomRelayPauseReason } from './roomRelayCaps'
import {
  branchRoom,
  continueRoom,
  markRoomReadIfViewing,
  roomSlackDestination,
  stopRoom,
  togglePinRoom,
  useRooms
} from './roomStore'
import { markHandoffRead } from './handoff'
import { HandoffBreadcrumb } from './HandoffViews'

import { CreateRoom, ROOM_SCENARIOS } from './RoomCreate'
import { RoomTranscript } from './RoomTranscript'
import { RoomComposer } from './RoomComposer'
import { RoomRunButtons } from './RoomRunControls'
import { RoomShareDialog } from './RoomShareDialog'
import { isGlobalAdmin, type RoomMessage } from './model'
import { insertRoomMention, openRoomShare, setRoomDraft } from './roomComposerEvents'

export { NEW_ROOM_ID, PinnedRoomsList, RoomList } from './RoomSidebarList'
// Upstream #243: its provenance test renders a room row from here.
export { RoomMessageRow } from './RoomTranscript'

const NO_MESSAGES: RoomMessage[] = []

const ROOM_SCENARIOS_JA: Record<string, { label: string; prompt: string }> = {
  review: {
    label: '案の相互レビュー',
    prompt: '案を相互にレビューし、境界の潜在的な問題点と意見の相違を指摘し、メンバー1人を選んで最終版を統合出力してください。'
  },
  research: {
    label: '共同リサーチ',
    prompt: '重要な観点を自主的に分担して調査し、各自の結論と根拠を相互検証したうえで、構造化された調査レポートにまとめてください。'
  },
  'code-audit': {
    label: 'コードレビュー',
    prompt: 'まず明確な技術案を出し、仲間がセキュリティ・境界条件・保守性の観点で突っ込み修正し、最終版を出力してください。'
  },
  coauthor: {
    label: '共同執筆',
    prompt: '分担を相談し、互いの下書きをレビュー修正し、合意後に執筆担当が最終納品版を出力してください。'
  }
}

/**
 * Upstream #249: resume a round paused at its limit without changing the brief. GOXF shows the round's own
 * limit card (RoomRoundCap: 「继续 / 调高并继续」) in the transcript instead; this stays exported for callers
 * that want the one-button form, and resumes the same card.
 */
export function RoomRoundLimitBanner({ roomId, rounds }: { roomId: string; rounds: number }) {
  const t = useT()
  return (
    <button
      type="button"
      data-testid="room-continue-rounds"
      onClick={() => void continueRoom(roomId)}
      title={t('Resume from where the room paused without changing the brief')}
      className="press rounded-full border border-accent-600/30 bg-accent-50 px-2.5 py-0.5 text-[11.5px] font-medium text-accent-600 hover:bg-accent-100"
    >
      {t('Continue for {count} more rounds', { count: rounds })}
    </button>
  )
}

/** Upstream #339: resume a room paused by a relay cap (fresh relay chain, same brief). */
export function RoomRelayPauseBanner({
  roomId,
  reason,
  maxRelayHops
}: {
  roomId: string
  reason: RoomRelayPauseReason
  maxRelayHops: number
}) {
  const t = useT()
  const label =
    reason === 'max-relay-hops'
      ? t('Continue for {count} more relays', { count: maxRelayHops })
      : reason === 'max-revisits'
        ? t('Continue with a fresh chain')
        : t('Allow hand-back and continue')
  return (
    <button
      type="button"
      data-testid="room-continue-relay"
      onClick={() => void continueRoom(roomId)}
      title={t('Resume from where the room paused without changing the brief')}
      className="press rounded-full border border-accent-600/30 bg-accent-50 px-2.5 py-0.5 text-[11.5px] font-medium text-accent-600 hover:bg-accent-100"
    >
      {label}
    </button>
  )
}

/** GOXF 阅读体验: the room with its right-side reading canvas. */
export function RoomView({ id }: { id: string }) {
  return <RoomReadingLayout roomId={id}><RoomConversation id={id} /></RoomReadingLayout>
}

function RoomConversation({ id }: { id: string }) {
  useDesktopLocale()
  const t = useT()
  const locale = useLocale()
  const room = useRooms((s) => s.rooms.find((r) => r.id === id))
  const speaker = useRooms((s) => s.speakers[id])
  const liveTools = useRooms((s) => s.liveTools[id])
  const liveLine = useRoomLive((s) => livePhrase(s.live[id]))
  const error = useRooms((s) => s.errors[id])
  const progress = useRooms((s) => s.turnProgress[id])
  // Upstream #339: a relay-cap pause (GOXF's own limit card covers the round limit).
  const relayPause = useRooms((s) => {
    const pause = s.roundLimitPauses[id]
    return pause?.reason && pause.reason !== 'round-limit' ? pause.reason : undefined
  })
  const audience = useRooms((s) => s.externalAudiences[id])
  const slackBound = useRooms((s) => Boolean(s.slackDestinations[id]))
  const branchParentExists = useRooms((s) =>
    Boolean(room?.branchOrigin && s.rooms.some((r) => r.id === room.branchOrigin!.parentRoomId))
  )

  // Upstream #244: 「完成时通知我」 for the round that is running.
  const roomWatched = useWatchStore(selectIsWatched(`room:${id}`))
  const infoOpen = useBotStore((s) => s.infoPanelOpen)
  const toggleInfoPanel = useBotStore((s) => s.toggleInfoPanel)
  const selectBot = useBotStore((s) => s.selectBot)

  const scroll = useRoomScroll(id, room?.messages ?? NO_MESSAGES)

  const insertMention = useCallback((memberName: string) => insertRoomMention(id, memberName), [id])
  const [conclusionOpen, setConclusionOpen] = useState(false)
  const [conclusionMessageId, setConclusionMessageId] = useState<string | undefined>(undefined)
  const [sentToParent, setSentToParent] = useState<{ parentRoomId: string; title: string } | null>(null)

  useEffect(() => {
    setConclusionOpen(false)
    setConclusionMessageId(undefined)
    setSentToParent(null)
  }, [id])

  // Upstream #265: a room that is on screen (focused, visible) keeps no unread count.
  useEffect(() => {
    const markVisible = () => markRoomReadIfViewing(id)
    markVisible()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', markVisible)
    if (typeof window !== 'undefined') window.addEventListener('focus', markVisible)
    return () => {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', markVisible)
      if (typeof window !== 'undefined') window.removeEventListener('focus', markVisible)
    }
  }, [id, room?.messages.length])

  const exportMessage = useCallback((messageId: string) => {
    const current = useRooms.getState().rooms.find((r) => r.id === id)
    if (current) void exportRoomMarkdownFile(current, messageId)
  }, [id])

  useEffect(() => {
    if (room?.handoffUnread) markHandoffRead(id)
  }, [id, room?.handoffUnread])

  const branchable = Boolean(
    room &&
    canBranchRoom(room, {
      slackDestinations: slackBound ? { [id]: true } : undefined,
      externalAudiences: audience ? { [id]: audience } : undefined
    })
  )
  const handleBranch = useCallback(async (messageId: string) => {
    const created = await branchRoom(id, messageId)
    if (created) selectBot(created.id)
  }, [id, selectBot])

  const handleOpenConclusion = useCallback((messageId?: string) => {
    setConclusionMessageId(messageId)
    setConclusionOpen(true)
  }, [])


  if (!room) return <CreateRoom />

  const slackDestination = roomSlackDestination(room)
  const slackLabel = (slackDestination?.channel ?? room.slackChannel ?? audience?.replace(/^Slack\s+/, ''))?.trim()
  const roomStatusLine = speaker
    ? `@${speaker} ${desktopCopy("正在回复…", "Replying…")}`
    : room.finalId
      ? desktopCopy("已定稿", "Finalized")
      : desktopCopy("{0} 位成员", "{0} Members", [room.members.length])
  const relayCaps = resolveRoomRelayCaps(room)
  const relayHops = room.relayChain?.hops ?? 0
  const showIdleRelayHops = !speaker && room.mode === 'auto' && relayHops > 0

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Quiet Grok Bot 3-Zone Header */}
      <PaneHeader className="gap-3 pr-3">
        <div className="no-drag flex min-w-0 flex-1 items-center gap-2">
          {speaker ? (
            <span
              role="status"
              data-testid="room-relay-status"
              className="hidden min-w-0 truncate text-[12px] shimmer-text sm:inline"
            >
              {room.mode === 'auto' && progress?.relayHop !== undefined && progress.relayHopLimit !== undefined
                ? `${t('Relay {hops}/{max}', { hops: progress.relayHop, max: progress.relayHopLimit })} · `
                : ''}
              @{speaker}{liveLine ? ` · ${liveLine}` : desktopCopy(" 思考中…", " Thinking…")}</span>
          ) : showIdleRelayHops && !slackLabel ? (
            <span
              data-testid="room-relay-hops"
              className="hidden shrink-0 items-center rounded-full bg-hover px-2.5 py-1 text-[11.5px] text-ink-secondary tabular-nums sm:inline-flex"
            >
              {t('Relay {hops}/{max}', { hops: relayHops, max: relayCaps.maxRelayHops })}
            </span>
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
            data-room-header-capsule
            onClick={toggleInfoPanel}
            aria-expanded={infoOpen}
            aria-label={`${roomDisplayTitle(room)} · ${roomStatusLine}`}
            title={`${roomDisplayTitle(room)} · ${room.members.map((m) => m.name).join(' · ')}`}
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
              seed={room.id}
              avatar={room.avatar}
              avatarShape={room.avatarShape}
              avatarColor={room.avatarColor}
            />
            {/* Upstream #265: title with the room's status line under it (Grok Bot capsule). */}
            <span className="flex min-w-0 flex-col items-start">
              <h1 className="max-w-full min-w-0 truncate text-[14px] leading-[18px] font-medium text-ink">
                {roomDisplayTitle(room)}
              </h1>
              <span
                className={cn(
                  '-mt-0.5 max-w-full truncate text-[10.5px] leading-[13px]',
                  speaker ? 'shimmer-text font-medium text-ink-secondary' : 'text-ink-muted'
                )}
                data-capsule-status
              >
                {roomStatusLine}
              </span>
            </span>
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
          {/* GOXF #75: 「停止」拆成「暂停 / 继续」和「停止」 */}
          <RoomRunButtons roomId={room.id} />
          {!isGlobalAdmin(room) && <NewTopicButton roomId={room.id} disabled={room.messages.length === 0} />}
          <IconButton
            label={roomWatched ? t('Watching this turn') : t('Notify when finished')}
            active={roomWatched}
            disabled={!speaker && !roomWatched}
            onClick={() => toggleRoomWatch(room)}
          >
            {roomWatched ? <BellRing aria-hidden /> : <Bell aria-hidden />}
          </IconButton>
          <TranscriptSearchButton />
          {room.messages.length > 0 && (
            <TranscriptExportMenu
              getDocument={() => {
                const current = useRooms.getState().rooms.find((item) => item.id === room.id) ?? room
                return buildRoomTranscript(current, locale)
              }}
            >
              <MenuItem onSelect={() => openRoomShare(id)}>{desktopCopy("生成分享页…", "Create share page…")}</MenuItem>
            </TranscriptExportMenu>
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
      {/* GOXF #68: 现在怎么派人（总控页不显示） */}
      {!isGlobalAdmin(room) && <RoomDispatchLine room={room} />}

      {room.branchOrigin && (
        <RoomBranchBanner
          room={room}
          sentTo={sentToParent}
          onOpenSendConclusion={() => handleOpenConclusion()}
        />
      )}
      <TranscriptSearchBar conversationId={id} messages={room.messages} focusMessage={focusRoomMessage} />
      <RoomContextFlash roomId={room.id} />
      <RoomGoalStrip room={room} />
      {error && (
        <div className="mx-auto mt-2 flex max-w-[780px] flex-wrap items-center gap-2 px-4">
          <p role="alert" className="text-[12.5px] text-status-error">
            {desktopNotice(error)}
          </p>
          {!speaker && relayPause && (
            <RoomRelayPauseBanner roomId={id} reason={relayPause} maxRelayHops={relayCaps.maxRelayHops} />
          )}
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
            <RoomAvatarCluster
              members={room.members}
              size="lg"
              ringClassName="ring-main"
              seed={room.id}
              avatar={room.avatar}
              avatarShape={room.avatarShape}
              avatarColor={room.avatarColor}
            />
            <h2 className="text-[17px] leading-6 font-medium tracking-tight text-ink">
              {roomDisplayTitle(room)}
            </h2>
          </div>

          <div className="flex max-w-xl flex-wrap justify-center gap-2">
            {ROOM_SCENARIOS.map((sc) => {
              // Upstream #181: Japanese labels and prompts for the starter scenarios.
              const localized = locale === 'ja' ? ROOM_SCENARIOS_JA[sc.id] : undefined
              const label = localized?.label ?? sc.label
              const prompt = localized?.prompt ?? sc.prompt
              return (
                <Button
                  key={sc.id}
                  size="sm"
                  onClick={() => {
                    const lead = room.members[0]?.name
                    setRoomDraft(id, lead ? `@${lead} ${prompt}` : prompt)
                  }}
                  className="h-8 text-[13px] font-normal"
                >
                  {label}
                </Button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={scroll.scrollRef} onScroll={scroll.onScroll} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <div className="flex flex-col gap-5">
              <RoomLoadEarlier hidden={scroll.hidden} onLoad={scroll.loadEarlier} />
              <RoomTranscript
                roomId={room.id}
                members={room.members}
                messages={scroll.visibleMessages}
                finalId={room.finalId}
                onMentionReply={insertMention}
                onExport={exportMessage}
                onBranch={branchable ? handleBranch : undefined}
                onSendToParent={room.branchOrigin && branchParentExists ? handleOpenConclusion : undefined}
              />

              {speaker && (
                <RoomTurnLive roomId={id} members={room.members} speaker={speaker}
                  tools={liveTools} onStop={() => stopRoom(id)} />
              )}
              <RoomMemberStreams roomId={id} members={room.members} speaker={speaker} />
            </div>
          </div>
          <RoomJumpToLatest away={scroll.away} unseen={scroll.unseen} onJump={scroll.jumpToLatest} />
        </div>
      )}

      {/* GOXF v25: members' browsers and the cards that need you, over the composer. */}
      <RoomMemberDock room={room} speaker={speaker} />

      {/* Upstream #244: follow-ups waiting for busy / offline members. */}
      <RoomOutboxPanel roomId={id} />
      <RoomComposer key={id} room={room} speaker={speaker} audience={audience} />
      <RoomShareDialog room={room} />
      {room.branchOrigin && (
        <SendConclusionDialog
          branch={room}
          open={conclusionOpen}
          initialMessageId={conclusionMessageId}
          onOpenChange={setConclusionOpen}
          onSent={(parentRoomId, title) => setSentToParent({ parentRoomId, title })}
        />
      )}
    </div>
  )
}
