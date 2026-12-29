import { RoomCoordinatorPick } from './RoomCoordinatorPicker'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { roomDisplayTitle } from './roomTitle'
import { useEffect, useMemo, useState } from 'react'
import { getPlatform } from '@adapters/platforms'
import { adapterRegistry } from '@adapters/registry'
import { ArrowRightLeft, ArrowUpRight, Pencil, Plus, RotateCcw, Trash2, UserMinus, UserRoundCog, X } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { AddRoomMembersDialog } from './AddRoomMembersDialog'
import { RoomRebindDialog } from './RoomRebindDialog'
import { PaneHeader } from '@/components/layout/PaneHeader'
import {
  ArkExportDocSvg,
  ArkRelayOrbSvg,
  ArkSlackWeaveSvg,
  ArkWorkspaceVaultSvg
} from '@/components/ui/ArkGlyphs'
import { AgentAvatar } from '@/avatars/AgentAvatar'
import { roomMemberAvatarState } from '@/avatars/avatarState'
import { Button } from '@/components/ui/Button'
import { StatusDot } from '@/components/ui/Status'
import { NumberStepper, SwitchPill } from '@/components/ui/Controls'
import { IconButton } from '@/components/ui/IconButton'
import { InlineEdit } from '@/components/ui/InlineEdit'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { RoomWorkflowSetting } from './RoomWorkflowSetting'
import { MemberBriefHint, RoomRouteModeSetting } from './RoomRouteModeSetting'
import { needsBrief } from './roomRouteMode'
import { Select } from '@/components/ui/Select'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { shortcutLabel } from '@/lib/shortcuts'
import { useBotStore } from '@/store/botStore'
import { deriveRoomTasks } from '@/workspace/roomTasks'
import { isGlobalAdmin, roomRecipient, type CollabRoom } from './model'
import {
  MAX_MAX_RELAY_HOPS,
  MAX_MAX_REVISITS_PER_MEMBER,
  MIN_MAX_RELAY_HOPS,
  MIN_MAX_REVISITS_PER_MEMBER,
  resolveRoomRelayCaps
} from './roomRelayCaps'
import { RoomAvatarCluster } from './RoomAvatarCluster'
import { collectOnlineBotIds } from './RoomGoalStrip'
// Upstream #265: room appearance (photo / character) editor.
import { RoomAvatarEditorDialog } from './RoomAvatarEditorDialog'
// Upstream #238 / #249: auto-folded room memory, pinned notes and the per-room prompt budget editor.
import { RoomMemorySection as RoomAutoMemorySection } from './RoomMemorySection'
import { exportRoomMarkdownFile } from './roomExport'
export { exportRoomMarkdownFile }
import {
  clearRoomTranscript,
  deleteRoom,
  moveMemberToRoom,
  removeMember,
  renameRoom,
  resetRoomAppearance,
  roomProjectTarget,
  roomSlackDestination,
  setGroupAdministrator,
  setRoomAvatar,
  setRoomRelayCapsEnabled,
  relayCapsEnabled,
  setRoomCharacter,
  updateRoomConfig,
  useRooms,
  MAX_ROOM_LIMIT
} from './roomStore'
import { encodeRoomMemberDrag, ROOM_MEMBER_DRAG_MIME } from './roomDnd'
import { SlackPanel } from './SlackPanel'
import { HandoffPanel } from './HandoffViews'
import { RoomFilesPanel } from './RoomFilesPanel'
import { WorkspaceTools } from './WorkspaceTools'
import { useMemberStatuses } from './memberStatus'
import { MemberStatusLine } from './RoomMemberStatus'
import { RoomContextSections } from './RoomContextSections'
import { RoomMemorySection } from './RoomMemoryUi'
// GOXF #66: 成员最近一次失败
import { latestMemberFailures } from './memberFailure'
import { failureAdvice } from './failureKind'
import { MemberFailureAdvice, MemberFailureChip } from './RoomMemberFailure'
import { RoomHourlyCapSetting } from './RoomHourlyCapSetting'
import { RoomBudgetSettings, RoomUsageSection } from './RoomUsageBudget'
import { ProjectAttachPanel } from '@/projects/ProjectAttachPanel'
import { projectAccessFor } from '@/projects/projectsClient'

type RoomTab = 'overview' | 'workspace' | 'slack' | 'handoff' | 'files'

export function RoomInspectorPanel({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  const t = useT()
  const toggleInfoPanel = useBotStore((s) => s.toggleInfoPanel)
  const bots = useBotStore((s) => s.bots)
  const accounts = useBotStore((s) => s.accounts)
  const selectBot = useBotStore((s) => s.selectBot)
  const speaker = useRooms((s) => s.speakers[room.id])
  const statuses = useMemberStatuses(room.id, room.members, speaker)
  const lastFailures = useMemo(() => latestMemberFailures(room.messages), [room.messages])
  const busyCount = Object.values(statuses).filter((st) => st.column === 'run').length
  // Select the boolean directly: `liveReplies[room.id]` is replaced on every streamed token,
  // and subscribing to the object would re-render the whole inspector per token.
  const speakerHasLiveReply = useRooms((s) =>
    Boolean(s.speakers[room.id] && s.liveReplies[room.id]?.author === s.speakers[room.id])
  )
  // Upstream #339 relay pause; in GOXF this also mirrors the limit card (roundCaps).
  const relayPause = useRooms((s) => s.roundLimitPauses[room.id])
  // GOXF #75: a room paused by 「暂停」 counts as paused for the member avatars too.
  const userPaused = useRooms((s) => Boolean(s.paused?.[room.id]))
  const audience = useRooms((s) => s.externalAudiences[room.id])
  const binding = useRooms((s) => s.slackDestinations[room.slackParent ?? room.id])
  const slackDestination = roomSlackDestination(room)
  const allRooms = useRooms((s) => s.rooms)
  const relayCaps = resolveRoomRelayCaps(room)
  const relayCapsOn = relayCapsEnabled(room)
  const relayHops = room.relayChain?.hops ?? 0
  const [tab, setTab] = useState<RoomTab>('overview')
  const [editing, setEditing] = useState(false)
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [adding, setAdding] = useState(false)
  const [rebindBotId, setRebindBotId] = useState<string | null>(null)
  const [movingBotId, setMovingBotId] = useState<string | null>(null)
  const [targetRoomId, setTargetRoomId] = useState('')
  const [memberFeedback, setMemberFeedback] = useState<{
    kind: 'error' | 'success'
    text: string
  } | null>(null)

  useEffect(() => {
    setEditing(false)
    setConfirmDelete(false)
    setMovingBotId(null)
    setTargetRoomId('')
    setMemberFeedback(null)
  }, [room.id])

  const otherRooms = allRooms.filter((r) => r.id !== room.id && !r.coordinatorId)
  const hermesAccount = room.members.find((m) => m.platform === 'hermes')?.accountId
  const onlineBotIds = useMemo(() => collectOnlineBotIds(accounts, bots), [accounts, bots])
  const taskSnapshot = useMemo(
    () => deriveRoomTasks(room, { speaker, onlineBotIds }),
    [room, speaker, onlineBotIds]
  )
  const memberStatusByBot = useMemo(
    () => new Map(taskSnapshot.members.map((m) => [m.botId, m])),
    [taskSnapshot]
  )
  const roomPaused = (Boolean(relayPause) || userPaused) && !speaker

  return (
    <>
      <PaneHeader className="pr-3">
        <IconButton
          label={desktopCopy("关闭", "Close")}
          shortcut={shortcutLabel('I')}
          className="no-drag ml-auto"
          onClick={toggleInfoPanel}
        >
          <X />
        </IconButton>
      </PaneHeader>

      <div className="min-h-0 flex-1 overflow-y-auto pb-5">
        {/* Quiet Room Hero */}
        <div className="flex items-center gap-3 px-4 pb-3">
          <button
            type="button"
            onClick={() => setAvatarEditorOpen(true)}
            aria-label={desktopCopy("群组外观", "Room appearance")}
            title={desktopCopy("群组外观", "Room appearance")}
            className="press-icon shrink-0 rounded-full"
          >
            <RoomAvatarCluster
              members={room.members}
              speakingName={speaker}
              size="md"
              ringClassName="ring-main"
              seed={room.id}
              avatar={room.avatar}
              avatarShape={room.avatarShape}
              avatarColor={room.avatarColor}
            />
          </button>
          <RoomAvatarEditorDialog
            open={avatarEditorOpen}
            onOpenChange={setAvatarEditorOpen}
            seed={room.id}
            value={{ avatar: room.avatar, avatarShape: room.avatarShape, avatarColor: room.avatarColor }}
            onChange={(next) => {
              if (!next.avatar && !next.avatarShape && !next.avatarColor) {
                resetRoomAppearance(room.id)
                return
              }
              if (next.avatar) setRoomAvatar(room.id, next.avatar)
              else {
                setRoomAvatar(room.id, undefined)
                setRoomCharacter(room.id, { shape: next.avatarShape, color: next.avatarColor })
              }
            }}
          />
          <div className="min-w-0 flex-1">
            {editing ? (
              <InlineEdit
                value={room.title}
                label={desktopCopy("群聊名称", "Group chat name")}
                className="h-7 text-[15px] font-semibold"
                onCommit={(next) => renameRoom(room.id, next)}
                onDone={() => setEditing(false)}
              />
            ) : (
              <p className="truncate text-[15px] leading-5 font-semibold tracking-tight text-ink">
                {roomDisplayTitle(room)}
              </p>
            )}
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-ink-secondary">
              <span
                aria-hidden
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  speaker ? 'animate-pulse bg-accent-600' : room.finalId ? 'bg-status-online' : 'bg-ink-muted/40'
                )}
              />
              <span className="shrink-0">
                {speaker
                  ? `@${speaker} ${desktopCopy("正在回复…", "Replying…")}`
                  : room.finalId
                    ? desktopCopy("已定稿", "Finalized")
                    : desktopCopy("协作群聊", "Group chat")}
              </span>
              <span className="truncate text-ink-muted">· {room.members.length}{desktopCopy(" 位成员", " Members")}</span>
            </p>
          </div>
          <IconButton label={desktopCopy("重命名", "Rename")} className="shrink-0" onClick={() => setEditing(true)}>
            <Pencil />
          </IconButton>
        </div>

        {/* Gliding Tabs */}
        <div className="px-4 pb-1">
          <SegmentedControl<RoomTab>
            value={tab}
            onValueChange={setTab}
            fullWidth
            size="sm"
            aria-label={desktopCopy("协作设置", "Collaboration Settings")}
            options={((opts) => (opts.length > 3 ? opts.map(({ icon: _icon, ...o }) => o) : opts))([
              // Four tabs don't fit the narrow panel with icons ("工…" / "Sla…"), so drop the icons then.
              { value: 'overview' as const, label: desktopCopy("编排", "Coordination"), icon: <ArkRelayOrbSvg /> },
              { value: 'workspace' as const, label: desktopCopy("工作区", "Workspace"), icon: <ArkWorkspaceVaultSvg /> },
              ...(isGlobalAdmin(room) ? [] : [{ value: 'slack' as const, label: 'Slack', icon: <ArkSlackWeaveSvg /> }]),
              { value: 'handoff' as const, label: '交接', icon: undefined },
              // GOXF #83 群文件：第 5 页。
              { value: 'files' as const, label: desktopCopy('文件', 'Files'), icon: undefined }
            ])}
          />
        </div>

        <div key={`${room.id}:${tab}`} className="animate-veil-in">
          {tab === 'overview' && (
            <>
              <Section title={desktopCopy("调度", "Coordination")}>
                <div className="flex flex-col gap-2.5 text-[12px]">
                  {isGlobalAdmin(room) ? <p>{desktopCopy("管理员可向已添加的 Bot 分派任务，回复在此汇总。", "The coordinator can delegate to added bots. Their replies appear here.")}</p> : <>
                    <SegmentedControl<CollabRoom['mode'] | 'admin'>
                      value={room.coordinatorId ? 'admin' : room.mode}
                      onValueChange={(mode) => mode === 'admin'
                        ? setGroupAdministrator(room.id, room.members[0]!.botId)
                        : updateRoomConfig(room.id, { mode })}
                      fullWidth
                      size="xs"
                      // Three options don't fit the narrow panel with an icon ("自主…"), so none carries one.
                      options={[
                        { value: 'auto', label: desktopCopy("自动派人", "Auto-assign") },
                        { value: 'manual', label: desktopCopy("手动派人", "Manual") },
                        { value: 'admin', label: '群管理员' }
                      ]}
                    />
                    {room.coordinatorId && (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-secondary">管理员</span>
                          <Select value={room.coordinatorId} onValueChange={(id) => setGroupAdministrator(room.id, id)}
                            size="xs" variant="field" aria-label="群管理员"
                            options={room.members.map((m) => ({ value: m.botId, label: m.name }))} />
                        </div>
                        <p className="text-[11px] text-ink-muted">发到本群的消息先交给管理员，由它分派给本群成员并汇总。只管本群。</p>
                      </>
                    )}
                    {!room.coordinatorId && <RoomCoordinatorPick room={room} />}
                    <RoomRouteModeSetting room={room} />
                    <RoomWorkflowSetting room={room} />
                  </>}

                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-ink-secondary">{desktopCopy("单轮上限", "Per-turn limit")}</span>
                    <NumberStepper
                      value={room.limit}
                      onChange={(limit) => updateRoomConfig(room.id, { limit })}
                      min={1}
                      max={MAX_ROOM_LIMIT}
                      suffix={desktopCopy("轮", " rounds")}
                      aria-label={desktopCopy("单轮上限", "Per-turn limit")}
                    />
                  </div>
                  <RoomHourlyCapSetting room={room} />
                  <RoomBudgetSettings room={room} />

                  {room.mode === 'auto' && (
                    <div
                      data-testid="room-relay-caps"
                      className="flex flex-col gap-2 rounded-lg border border-line bg-surface/60 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] font-medium text-ink-secondary">
                          {t('Relay loop prevention')}
                        </span>
                        <span className="flex items-center gap-2">
                          {relayCapsOn && (relayHops > 0 || relayPause?.reason) && (
                            <span
                              data-testid="room-inspector-relay-hops"
                              className="text-[10.5px] text-ink-muted tabular-nums"
                            >
                              {t('Relay {hops}/{max}', { hops: relayHops, max: relayCaps.maxRelayHops })}
                            </span>
                          )}
                          {/* GOXF: off by default (the auto-chat limit card already stops long relays); on = upstream #339 caps. */}
                          <SwitchPill
                            size="sm"
                            checked={relayCapsOn}
                            onCheckedChange={(on) => setRoomRelayCapsEnabled(room.id, on)}
                            aria-label={desktopCopy('启用接力防循环', 'Enable relay loop prevention')}
                          />
                        </span>
                      </div>
                      <p className="text-[11px] leading-[15px] text-ink-muted">
                        {relayCapsOn
                          ? t('Pause autonomous handoffs before bots get stuck in a loop.')
                          : desktopCopy('默认关闭：只按上面的单轮上限停下。打开后，接力跳数、每人次数、立即回传也会让本群暂停。',
                            'Off by default: only the per-turn limit above stops a round. Turn on to also pause on relay hops, turns per member and hand-backs.')}
                      </p>
                      {relayCapsOn && (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] text-ink-secondary">{t('Max relay hops')}</span>
                            <NumberStepper
                              value={relayCaps.maxRelayHops}
                              onChange={(maxRelayHops) => updateRoomConfig(room.id, { maxRelayHops })}
                              min={MIN_MAX_RELAY_HOPS}
                              max={MAX_MAX_RELAY_HOPS}
                              aria-label={t('Max relay hops')}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] text-ink-secondary">{t('Max turns per member')}</span>
                            <NumberStepper
                              value={relayCaps.maxRevisitsPerMember}
                              onChange={(maxRevisitsPerMember) => updateRoomConfig(room.id, { maxRevisitsPerMember })}
                              min={MIN_MAX_REVISITS_PER_MEMBER}
                              max={MAX_MAX_REVISITS_PER_MEMBER}
                              aria-label={t('Max turns per member')}
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] text-ink-secondary">{t('Allow relay return')}</span>
                            <SwitchPill
                              size="sm"
                              checked={relayCaps.allowRelayReturn}
                              onCheckedChange={(allowRelayReturn) => updateRoomConfig(room.id, { allowRelayReturn })}
                              aria-label={t('Allow relay return')}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </Section>

              <RoomUsageSection room={room} />

              <Section title={busyCount ? desktopCopy("成员 · {0} 位在忙", "Members · {0} busy", [String(busyCount)]) : desktopCopy("成员", "Members")} count={room.members.length} flush
                action={<IconButton size="sm" label={isGlobalAdmin(room) ? '管理员调度自动同步 Bot 列表' : '添加成员'}
                  disabled={isGlobalAdmin(room)} onClick={() => setAdding(true)}><Plus aria-hidden /></IconButton>}>
                <AddRoomMembersDialog roomId={room.id} open={adding} onOpenChange={setAdding} />
                {rebindBotId && (
                  <RoomRebindDialog roomId={room.id} botId={rebindBotId} open onOpenChange={(v) => { if (!v) setRebindBotId(null) }} />
                )}
                {memberFeedback && (
                  <p
                    role={memberFeedback.kind === 'error' ? 'alert' : 'status'}
                    className={cn(
                      'mx-4 mb-2 rounded-lg px-2.5 py-1.5 text-[11.5px]',
                      memberFeedback.kind === 'error'
                        ? 'bg-status-error/10 text-status-error'
                        : 'bg-status-online/10 text-status-online-ink'
                    )}
                  >
                    {memberFeedback.text}
                  </p>
                )}
                <ul className="flex flex-col gap-0.5 px-2">
                  {room.members.map((m) => {
                    const bot = bots.find((b) => b.id === m.botId)
                    const acc = accounts[m.accountId]
                    const adapterStatus = adapterRegistry.get(m.platform)?.getStatus(m.accountId)
                    const status =
                      acc?.status && acc.status !== 'offline'
                        ? acc.status
                        : adapterStatus && adapterStatus !== 'offline'
                          ? adapterStatus
                          : (acc?.status ?? 'offline')
                    const isSpeaking = speaker === m.name || statuses[m.botId]?.column === 'run'
                    const platform = getPlatform(m.platform)
                    const memberTaskStatus = memberStatusByBot.get(m.botId)
                    const isMoving = movingBotId === m.botId
                    // GOXF #66: 有建议的失败替换状态行（效果图 v39-room-failure）；成员在答时照常显示状态。
                    const failure = lastFailures[m.botId]
                    const failureShown = Boolean(failure && !isSpeaking && failureAdvice(failure.kind))
                    const isQueuedNext =
                      memberTaskStatus?.state === 'waiting' ||
                      Boolean(relayPause?.pending.some((pending) => pending.botId === m.botId))
                    const avatarState = roomMemberAvatarState({
                      isSpeaker: isSpeaking,
                      hasLiveReply: speakerHasLiveReply,
                      isQueuedNext,
                      roomPaused
                    })
                    const cannotRemove = isGlobalAdmin(room) || room.members.length <= 1
                    const eligibleTargets = otherRooms.filter(
                      (r) =>
                        r.members.length < 6 &&
                        !r.members.some(
                          (tm) =>
                            tm.botId === m.botId ||
                            tm.name.toLowerCase() === m.name.toLowerCase()
                        )
                    )
                    return (
                      <li
                        key={m.botId}
                        draggable={!cannotRemove && !isMoving}
                        title={cannotRemove ? undefined : desktopCopy("拖到 Bot 列表可移出，拖到其他群聊可转移", "Drag to the bot list to remove this member, or to another group chat to move them.")}
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData(ROOM_MEMBER_DRAG_MIME, encodeRoomMemberDrag(room.id, m.botId))
                          e.dataTransfer.setData('text/plain', m.name)
                        }}
                        className={cn(
                          'group flex cursor-grab flex-col gap-2 rounded-xl px-2 py-1.5 transition-colors active:cursor-grabbing',
                          isSpeaking ? 'bg-accent-50/70' : 'hover:bg-hover'
                        )}
                      >
                        <div className={cn('flex gap-2.5', failureShown ? 'items-start' : 'items-center')}>
                          <span
                            className="relative inline-flex shrink-0"
                            data-member-avatar-state={avatarState}
                          >
                            <AgentAvatar
                              botId={m.botId}
                              name={m.name}
                              avatar={bot?.avatar}
                              platformId={m.platform}
                              state={avatarState}
                              animate={avatarState !== 'idle' && avatarState !== 'sleep'}
                              size={24}
                              ringClassName="ring-main"
                            />
                            {status !== 'online' && (
                              <StatusDot
                                status={status}
                                className={cn(
                                  'absolute -top-0.5 -left-0.5 size-2 ring-[1.5px] ring-main',
                                  status === 'busy' && 'animate-pulse'
                                )}
                              />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <p className="truncate text-[13px] font-medium text-ink" title={m.name}>{m.name}</p>
                              {memberTaskStatus?.role === 'coordinator' && (
                                <span className="shrink-0 rounded-full bg-accent-50 px-1.5 py-0.5 text-[10px] font-medium text-accent-600">
                                  {desktopCopy("管理员", "Coordinator")}
                                </span>
                              )}
                              {failure && <MemberFailureChip kind={failure.kind} />}
                            </div>
                            {failureShown ? (
                              <div className="mt-0.5"><MemberFailureAdvice roomId={room.id} member={m} failure={failure!} /></div>
                            ) : (
                              <MemberStatusLine status={statuses[m.botId]}
                                fallback={`${m.takeover ? desktopCopy('接手 @{0} · ', 'Took over from @{0} · ', [m.takeover.fromName]) : ''}${platform.name}${acc?.handle && acc.handle !== m.name ? ` · ${acc.handle}` : ''}`} />
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            {!isGlobalAdmin(room) && (
                              <button
                                type="button"
                                title={desktopCopy("换一个 Bot 接手 {0}", "Hand {0} over to another Bot", [m.name])}
                                aria-label={desktopCopy("换一个 Bot 接手 {0}", "Hand {0} over to another Bot", [m.name])}
                                disabled={isSpeaking}
                                onClick={() => setRebindBotId(m.botId)}
                                className={cn('press-icon grid size-6 place-items-center rounded-full text-ink-muted hover:bg-active hover:text-ink', isSpeaking && 'opacity-50')}
                              >
                                <UserRoundCog className="size-3.5" />
                              </button>
                            )}
                            {bot && (
                              <button
                                type="button"
                                title={desktopCopy("打开 {0}", "Open {0}", [(m.name)])}
                                aria-label={desktopCopy("打开 {0}", "Open {0}", [(m.name)])}
                                onClick={() => selectBot(bot.id)}
                                className="press-icon grid size-6 place-items-center rounded-full text-ink-muted hover:bg-active hover:text-ink"
                              >
                                <ArrowUpRight className="size-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title={
                                cannotRemove
                                  ? desktopCopy("群聊至少保留一位成员", "A group chat must keep at least one member.")
                                  : desktopCopy("将 {0} 移动到其他群组", "Move {0} to another group", [(m.name)])
                              }
                              aria-label={desktopCopy("移动 {0}", "Move {0}", [(m.name)])}
                              disabled={cannotRemove}
                              onClick={() => {
                                setMemberFeedback(null)
                                if (isMoving) {
                                  setMovingBotId(null)
                                  setTargetRoomId('')
                                  return
                                }
                                setMovingBotId(m.botId)
                                setTargetRoomId(eligibleTargets[0]?.id ?? '')
                              }}
                              className={cn(
                                'press-icon grid size-6 place-items-center rounded-full hover:bg-active hover:text-ink',
                                isMoving ? 'bg-active text-ink' : 'text-ink-muted',
                                cannotRemove && 'opacity-50'
                              )}
                            >
                              <ArrowRightLeft className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              title={isGlobalAdmin(room) ? desktopCopy("管理员调度自动同步 Bot 列表", "Bots are synced automatically in coordinator-managed chats.") : cannotRemove ? desktopCopy("群聊至少保留一位成员", "A group chat must keep at least one member.") : `移出 ${m.name}`}
                              aria-label={`移出 ${m.name}`}
                              disabled={cannotRemove}
                              onClick={() => {
                                const res = removeMember(room.id, m.botId)
                                if (!res.ok) {
                                  setMemberFeedback({
                                    kind: 'error',
                                    text: res.error ?? desktopCopy("无法移出成员", "Couldn’t remove the member.")
                                  })
                                } else {
                                  if (isMoving) {
                                    setMovingBotId(null)
                                    setTargetRoomId('')
                                  }
                                  setMemberFeedback({
                                    kind: 'success',
                                    text: desktopCopy("已将 {0} 移出当前群聊", "Removed {0} from the current group chat.", [(m.name)])
                                  })
                                }
                              }}
                              className={cn(
                                'press-icon grid size-6 place-items-center rounded-full text-ink-muted hover:bg-status-error/15 hover:text-status-error',
                                cannotRemove && 'opacity-50'
                              )}
                            >
                              <UserMinus className="size-3.5" />
                            </button>
                          </div>
                        </div>

                        {bot && !isGlobalAdmin(room) && needsBrief(room, bot.description) && <MemberBriefHint member={m} />}

                        {isMoving && (
                          <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-surface p-2 text-[11.5px]">
                            {otherRooms.length === 0 ? (
                              <span className="text-ink-muted">{desktopCopy("暂无其他群聊可转移", "No other group chats are available.")}</span>
                            ) : (
                              <>
                                <Select
                                  size="xs"
                                  aria-label={`选择 ${m.name} 的目标群聊`}
                                  value={targetRoomId}
                                  onValueChange={setTargetRoomId}
                                  options={otherRooms.map((r) => {
                                    const dup = r.members.some(
                                      (tm) =>
                                        tm.botId === m.botId ||
                                        tm.name.toLowerCase() === m.name.toLowerCase()
                                    )
                                    const reason = dup ? desktopCopy("已存在", "Exists") : ''
                                    return { value: r.id, label: r.title, description: reason || undefined, disabled: Boolean(reason) }
                                  })}
                                />
                                <div className="flex items-center justify-end gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setMovingBotId(null)
                                      setTargetRoomId('')
                                    }}
                                    className="h-6 px-2 text-[11px]"
                                  >{desktopCopy("取消", "Cancel")}</Button>
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={!targetRoomId}
                                    onClick={() => {
                                      const target = otherRooms.find((r) => r.id === targetRoomId)
                                      const res = moveMemberToRoom(room.id, m.botId, targetRoomId)
                                      if (!res.ok) {
                                        setMemberFeedback({
                                          kind: 'error',
                                          text: res.error ?? desktopCopy("转移成员失败", "Couldn’t move the member.")
                                        })
                                      } else {
                                        setMovingBotId(null)
                                        setTargetRoomId('')
                                        setMemberFeedback({
                                          kind: 'success',
                                          text: `已将 ${m.name} 转移到「${target?.title ?? desktopCopy("目标群聊", "Destination group chat")}」`
                                        })
                                      }
                                    }}
                                    className="h-6 px-2.5 text-[11px]"
                                  >{desktopCopy("确认转移", "Confirm move")}</Button>
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </Section>

              {/* GOXF #71 群记忆 */}
              {!isGlobalAdmin(room) && <RoomMemorySection room={room} />}
              {/* Upstream #238 / #249: 自动记忆与提示词预算 */}
              <RoomAutoMemorySection room={room} />
              {!isGlobalAdmin(room) && <RoomContextSections room={room} />}

              <Section title={desktopCopy("操作", "Actions")}>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={room.messages.length === 0}
                    onClick={() => exportRoomMarkdownFile(room)}
                    className="flex-1"
                  >
                    <ArkExportDocSvg className="size-3.5" />{desktopCopy("导出", "Export")}</Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={room.messages.length === 0}
                    onClick={() => clearRoomTranscript(room.id)}
                    title={desktopCopy("清空对话", "Clear conversation")}
                  >
                    <RotateCcw className="size-3.5" />{desktopCopy("清空", "Clear")}</Button>
                  <Button
                    size="sm"
                    variant={confirmDelete ? 'danger-confirm' : 'danger'}
                    onClick={() => {
                      if (!confirmDelete) {
                        setConfirmDelete(true)
                        return
                      }
                      deleteRoom(room.id)
                    }}
                    onBlur={() => setConfirmDelete(false)}
                  >
                    <Trash2 className="size-3.5" />
                    {confirmDelete ? desktopCopy("确认", "Confirm") : desktopCopy("删除", "Delete")}
                  </Button>
                </div>
              </Section>
            </>
          )}

          {tab === 'workspace' && (
            <ProjectAttachPanel
              className="mb-4"
              target={roomProjectTarget(room, binding)}
              access={[...new Set(room.members.map((m) => projectAccessFor(m.platform, 'room')))]}
              onAttach={(reference) =>
                window.dispatchEvent(
                  new CustomEvent('botark:room-append-draft', {
                    detail: { roomId: room.id, reference }
                  })
                )
              }
            />
          )}
          {tab === 'workspace' && (
            <WorkspaceTools
              scope={room.id}
              recipient={roomRecipient(room, slackDestination ? `Slack ${slackDestination.channel}` : audience)}
              hermesAccount={hermesAccount}
              roomTitle={room.title}
              variant="inspector"
              external={Boolean(room.slackChannel || slackDestination || audience)}
              append={(reference) =>
                window.dispatchEvent(
                  new CustomEvent('botark:room-append-draft', {
                    detail: { roomId: room.id, reference }
                  })
                )
              }
            />
          )}

          {tab === 'handoff' && <HandoffPanel room={room} />}

          {tab === 'files' && <RoomFilesPanel room={room} />}

          {tab === 'slack' && !room.coordinatorId &&
            (room.slackParent ? (
              <Section title={desktopCopy("Slack 线程", "Slack Thread")}>
                <p className="font-mono text-[11.5px] text-ink-secondary">
                  {room.slackChannel} · {room.slackThread}
                </p>
              </Section>
            ) : (
              <SlackPanel id={room.id} variant="inspector" />
            ))}
        </div>
      </div>
    </>
  )
}
