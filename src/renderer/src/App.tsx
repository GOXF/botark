import { desktopCopy } from '@/lib/desktopCopy'
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { adapterRegistry } from '@adapters/registry'
import { BoardView, ProjectDetail } from '@/components/workspace/BoardView'
import { useBoardDetail } from '@/store/boardDetailStore'
import { PaneGrid } from '@/components/workspace/PaneGrid'
import { WorkspaceTopBar } from '@/components/workspace/WorkspaceTopBar'
import { startWorkspaceSync } from '@/services/workspaceSync'
import { startPopoutHost } from '@/services/popoutSync'
import { usePanes } from '@/store/paneStore'
import { AppShell } from '@/components/layout/AppShell'
import { hasSeenOnboarding } from '@/components/onboarding/onboardingState'
import { PeerDmView } from '@/components/peers/PeerDmView'
import { PeerRoomView } from '@/components/peers/PeerRoomView'
import { PeerPairingDialog } from '@/components/peers/PeerPairingDialog'
import { WorkspaceRulePromptHost } from '@/rooms/WorkspaceRuleDialog'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { GoxfUpdateBanner } from '@/components/update/GoxfUpdateBanner'
import { useNoticeBusySync } from '@/components/update/NoticeOverlayApp'
import { getBridge } from '@/lib/bridge'
import { usePeerSelection } from '@/services/peerSelection'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { ToastHost } from '@/components/ui/ToastHost'
import { openSettingsFromMenu, useGlobalShortcuts } from '@/lib/shortcuts'
import { addRoom, stopRoom, submitBrief, updateRoomConfig, useRooms } from '@/rooms/roomStore'
import { retryRoomMember } from '@/rooms/roomRetry'
import { startMcpAutoStart } from '@/services/mcpAutoStart'
import { applySlackConnection } from '@/rooms/slackRooms'
import { startAdapterBridge } from '@/services/adapterBridge'
import { startDesktopNotifications } from '@/services/desktopNotifications'
import { acquireDesktopLiveRunsSync } from '@/services/desktopLiveRunsSync'
import { startDispatchRuntimeBridge } from '@/services/dispatchRuntimeBridge'
import { startMobileSyncBridge } from '@/services/mobileSyncBridge'
import { startSchedulesBridge } from '@/services/schedulesBridge'
import { startOutboxBridge } from '@/services/outboxBridge'
import { startPromptTemplatesBridge } from '@/services/promptTemplatesBridge'
import { startTrayBridge } from '@/services/trayBridge'
import { startSidebarVisibilityBridge } from '@/services/sidebarVisibilityBridge'
import { startTurnWatch } from '@/services/turnWatch'
import { useBotStore } from '@/store/botStore'
import { useOutboxStore } from '@/store/outboxStore'
import { startPrefsSync, usePrefsStore } from '@/store/prefsStore'
import { ChatArea } from '@/components/chat/ChatArea'
import { usePromptStore } from '@/store/promptStore'
import { ExternalConfirmHost } from '@/components/external/ExternalConfirmHost'

const PromptLibraryDialog = lazy(() => import('@/components/chat/PromptLibraryDialog').then(({ PromptLibraryDialog }) => ({ default: PromptLibraryDialog })))
const SettingsView = lazy(() => import('@/components/settings/SettingsView').then(({ SettingsView }) => ({ default: SettingsView })))
const RoomView = lazy(() => import('@/rooms/RoomView').then(({ RoomView }) => ({ default: RoomView })))
const RoomInspectorPanel = lazy(() =>
  import('@/rooms/RoomInspectorPanel').then(({ RoomInspectorPanel }) => ({ default: RoomInspectorPanel }))
)
const InfoPanel = lazy(() => import('@/components/info/InfoPanel').then(({ InfoPanel }) => ({ default: InfoPanel })))
const PeerRoomInspectorPanel = lazy(() =>
  import('@/components/peers/PeerRoomInspectorPanel').then(({ PeerRoomInspectorPanel }) => ({ default: PeerRoomInspectorPanel }))
)
const WorkspaceCanvas = lazy(() => import('@/components/canvas/WorkspaceCanvas').then(({ WorkspaceCanvas }) => ({ default: WorkspaceCanvas })))
const LiveRunsOverviewPanel = lazy(() =>
  import('@/components/workspace/LiveRunsOverviewPanel').then(({ LiveRunsOverviewPanel }) => ({ default: LiveRunsOverviewPanel }))
)
const AddBotDialog = lazy(() => import('@/components/add-bot/AddBotDialog').then(({ AddBotDialog }) => ({ default: AddBotDialog })))
const OnboardingDialog = lazy(() =>
  import('@/components/onboarding/OnboardingGuide').then(({ OnboardingDialog }) => ({ default: OnboardingDialog }))
)
const CommandPalette = lazy(() =>
  import('@/components/palette/CommandPalette').then(({ CommandPalette }) => ({ default: CommandPalette }))
)

function OnDemandMount({ open, children }: { open: boolean; children: ReactNode }) {
  const [hasOpened, setHasOpened] = useState(open)
  useEffect(() => {
    if (open) setHasOpened(true)
  }, [open])

  // Keep Radix mounted after the first open so it can animate out and restore focus.
  return open || hasOpened ? <Suspense fallback={null}>{children}</Suspense> : null
}

export default function App() {
  usePrefsStore((s) => s.locale)
  useNoticeBusySync()
  const settingsOpen = useBotStore((s) => s.settingsOpen)
  const canvasOpen = useBotStore((s) => s.canvasOpen)
  const liveRunsOpen = useBotStore((s) => s.liveRunsOpen)
  const addBotOpen = useBotStore((s) => s.addBotOpen)
  const onboardingOpen = useBotStore((s) => s.onboardingOpen)
  const libraryOpen = usePromptStore((s) => s.libraryOpen)
  const paletteOpen = useBotStore((s) => s.paletteOpen)
  const selectedBotId = useBotStore((s) => s.selectedBotId)
  const selectedPeerId = usePeerSelection((s) => s.selectedPeerId)
  const selectedPeerRoomId = usePeerSelection((s) => s.selectedRoomId)
  const creatingPeerRoom = usePeerSelection((s) => s.creatingRoom)
  const pairingOpen = usePeerSelection((s) => s.pairingOpen)
  const peerOpen = creatingPeerRoom || Boolean(selectedPeerRoomId || selectedPeerId)
  const selectedRoom = useRooms((s) => s.rooms.find((r) => r.id === selectedBotId))
  const view = usePanes((s) => s.view)
  const firstRoomId = useRooms((s) => s.rooms[0]?.id)
  const roomSelected = selectedBotId === 'room-create' || Boolean(selectedRoom)
  // GOXF: a member's row picked inside 协作 shows that member's conversation and its own details.
  const memberRoomId = useRooms((s) =>
    roomSelected || !selectedBotId ? undefined : s.rooms.find((r) => r.members.some((m) => m.botId === selectedBotId))?.id
  )
  const collabMemberId = view === 'collab' && memberRoomId ? selectedBotId : undefined
  // 协作 shows the selected group chat, else the first one, else the new-group form.
  const collabRoomId = roomSelected && selectedBotId ? selectedBotId : memberRoomId ?? firstRoomId ?? 'room-create'
  const activeRoom = useRooms((s) => (collabMemberId ? undefined : s.rooms.find((r) => r.id === collabRoomId)))
  // Upstream #265: a peer group room (not the new-room form, not a peer DM) gets its own inspector.
  const peerRoomSelected = Boolean(selectedPeerRoomId && !selectedPeerId && !creatingPeerRoom)
  // Details slide open next to a selected bot, active collaboration room or peer group room (and not while in Settings or Canvas).
  const infoOpen = useBotStore(
    (s) =>
      !s.settingsOpen &&
      !s.canvasOpen &&
      !s.liveRunsOpen &&
      s.infoPanelOpen &&
      (peerOpen
        ? peerRoomSelected
        : view !== 'board' &&
          (view === 'collab' && !collabMemberId ? Boolean(activeRoom) : s.bots.some((b) => b.id === s.selectedBotId)))
  )
  const setAddBotOpen = useBotStore((s) => s.setAddBotOpen)
  // 任务 page: the picked project's detail lives in the same right slot as the chat's, top to bottom.
  const boardPicked = useBoardDetail((s) => s.picked)
  const setBoardPicked = useBoardDetail((s) => s.setPicked)
  const boardAside = view === 'board' && !settingsOpen && !liveRunsOpen && !peerOpen && Boolean(boardPicked)

  useEffect(() => {
    const stop = startAdapterBridge()
    const stopNotifications = startDesktopNotifications()
    const stopMobileSync = startMobileSyncBridge()
    const stopDispatchRuntime = startDispatchRuntimeBridge()
    const stopLiveRunsSync = acquireDesktopLiveRunsSync()
    const stopSchedules = startSchedulesBridge()
    const stopOutbox = startOutboxBridge()
    const stopPromptTemplates = startPromptTemplatesBridge()
    const stopTray = startTrayBridge()
    const stopSidebarVisibility = startSidebarVisibilityBridge()
    const stopWatch = startTurnWatch()
    // After reload the zustand status may still say online, but adapters have
    // no live session — reconnect Muse/Grok/Hark so send does not fail.
    const { accounts, connectAccount, addBot, removeAccountFromBot } = useBotStore.getState()
    for (const account of Object.values(accounts)) {
      if (
        account.platformId === 'meta-muse' ||
        account.platformId === 'grok' ||
        account.platformId === 'hark' ||
        account.platformId === 'dot' ||
        account.platformId === 'gemini' ||
        account.platformId === 'qwen' ||
        account.platformId === 'doubao' ||
        account.platformId === 'gemini-web' ||
        account.platformId === 'hermes' ||
        account.platformId === 'antigravity' ||
        account.platformId === 'cue' ||
        account.platformId === 'ds-bot' ||
        account.platformId === 'orca' ||
        account.platformId === 'today'
      ) {
        void connectAccount(account.id)
      }
    }
    // Enforce 1-account-per-bot across all bots (remove any extra attached accounts)
    for (const b of useBotStore.getState().bots) {
      if (b.accountIds.length > 1) {
        const keepId = b.activeAccountId && b.accountIds.includes(b.activeAccountId) ? b.activeAccountId : b.accountIds[0]!
        for (const id of b.accountIds) {
          if (id !== keepId) {
            removeAccountFromBot(b.id, id)
          }
        }
      }
    }
    // Auto-hydrate all pre-provisioned Dot accounts from dot-accounts.json (strictly 1 account = 1 bot)
    const dotBridge = typeof window !== 'undefined' ? window.electron?.dot : undefined
    if (dotBridge?.rpc) {
      void dotBridge
        .rpc({ accountId: 'acc_dot_default', op: 'listStoredAccounts' })
        .then((res) => {
          if (!res?.ok || !Array.isArray(res.data)) return
          const storedList = res.data as Array<{
            accountId: string
            handle?: string
            displayName?: string
            planType?: string
          }>
          const validIds = new Set(storedList.map((x) => x.accountId).filter(Boolean))
          // Remove any stale Dot bots/accounts whose account is no longer in dot-accounts.json
          if (validIds.size > 0) {
            useBotStore.setState((s) => {
              const nextAccounts = { ...s.accounts }
              for (const [id, acc] of Object.entries(nextAccounts)) {
                if (acc.platformId === 'dot' && !validIds.has(id)) {
                  delete nextAccounts[id]
                }
              }
              return {
                accounts: nextAccounts,
                bots: s.bots.filter((b) => {
                  if (b.platformId !== 'dot') return true
                  const accId = b.activeAccountId || b.accountIds[0]
                  return Boolean(accId && validIds.has(accId))
                })
              }
            })
          }
          for (const item of storedList) {
            const accId = item.accountId
            if (!accId) continue
            const label = item.handle || item.displayName || accId
            const curState = useBotStore.getState()
            const existingBotForAcc = curState.bots.find(
              (b) =>
                b.platformId === 'dot' &&
                (b.activeAccountId === accId || b.accountIds.includes(accId))
            )
            if (!existingBotForAcc) {
              const botId =
                accId === 'acc_dot_default'
                  ? 'bot_dot_default'
                  : `bot_${accId}`
              addBot({
                id: botId,
                platformId: 'dot',
                name: `Dot · ${label}`,
                emoji: '🪐',
                accounts: [
                  {
                    key: accId,
                    accountId: accId,
                    displayName: label,
                    handle: item.handle ?? label
                  }
                ],
                background: Boolean(curState.selectedBotId)
              })
            } else {
              void curState.connectAccount(accId)
            }
          }
        })
        .catch(() => undefined)
    }
    return () => {
      stopWatch()
      stopTray()
      stopOutbox()
      stopPromptTemplates()
      stopSidebarVisibility()
      stopSchedules()
      stopLiveRunsSync()
      stopDispatchRuntime()
      stopMobileSync()
      stopNotifications()
      stop()
    }
  }, [])

  // Handle `--open-grok-login` startup trigger or first-visit full-screen guide
  useEffect(() => {
    const triggerGrokLoginFlow = () => {
      const state = useBotStore.getState()
      const offlineGrok = Object.values(state.accounts).find(
        (a) => a.platformId === 'grok' && (a.status === 'offline' || a.status === 'error')
      )
      if (offlineGrok) {
        const owner = state.bots.find((b) => b.accountIds.includes(offlineGrok.id))
        if (owner) state.selectBot(owner.id)
        void state.openGrokLogin(offlineGrok.id, false)
        return
      }
      state.setAddBotOpen(true, 'grok')
    }

    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
    if (params?.get('openGrokLogin') === '1') {
      const timer = setTimeout(triggerGrokLoginFlow, 220)
      return () => clearTimeout(timer)
    }

    if (!hasSeenOnboarding() && useBotStore.getState().bots.length > 0) {
      useBotStore.getState().setOnboardingOpen(true)
    }

    const onTrigger = () => triggerGrokLoginFlow()
    window.addEventListener('bothub:open-grok-login', onTrigger)
    return () => window.removeEventListener('bothub:open-grok-login', onTrigger)
  }, [])

  useEffect(() => startPrefsSync(), [])
  useEffect(() => startWorkspaceSync(), [])
  useEffect(() => startPopoutHost(), [])
  useEffect(() => {
    const workspace = getBridge()?.workspace
    if (!workspace?.manage) return
    return startMcpAutoStart((scope, request) => workspace.manage(scope, request))
  }, [])
  // An upstream PeerSync DM/room replaces the main area; switching 会话/协作/任务 goes back to that view.
  useEffect(() => usePeerSelection.getState().clear(), [view])
  useEffect(() => window.electron?.onOpenSettings?.(openSettingsFromMenu), [])
  useEffect(
    () =>
      getBridge()?.credentialVault?.onOpenWebSession?.(({ botId, url }) => {
        const state = useBotStore.getState()
        if (!state.bots.some((bot) => bot.id === botId)) return
        state.selectBot(botId)
        useBotStore.getState().openWebSessionAt(url)
      }),
    []
  )
  useEffect(() => {
    // Only resume an explicitly connected bridge after a renderer reload.
    if (sessionStorage.getItem('botark.slack.connected') !== '1') return
    const bridge = window.electron?.slack
    if (!bridge) return
    let live = true
    void bridge.request({ op: 'status' })
      .then((state) => { if (live) applySlackConnection(bridge, state) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  useGlobalShortcuts()

  // Test harness for CDP/E2E scripts (dev, or ?e2e=1 / localStorage BOTHUB_E2E).
  useEffect(() => {
    const e2e =
      import.meta.env.DEV ||
      (typeof window !== 'undefined' &&
        (new URLSearchParams(window.location.search).get('e2e') === '1' ||
          window.localStorage.getItem('BOTHUB_E2E') === '1'))
    if (!e2e) return
    Object.assign(window, {
      __bothub: {
        store: useBotStore,
        rooms: useRooms,
        outbox: useOutboxStore,
        prefs: usePrefsStore,
        adapterRegistry,
        // GOXF: room actions for scripts/goxf-fixture.mjs.
        panes: usePanes,
        roomActions: { addRoom, submitBrief, stopRoom, retryRoomMember, updateRoomConfig }
      }
    })
  }, [])

  return (
    <>
      <div className="relative isolate h-full">
        {/* GOXF: in Electron the notices render in their own overlay view (NoticeOverlayApp). */}
        {!getBridge()?.goxfNotice && <GoxfUpdateBanner />}
        <ToastHost />
        <AppShell
          asideOpen={infoOpen || boardAside}
          sidebar={<Sidebar onAddBot={() => setAddBotOpen(true)} />}
          main={
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {!settingsOpen && <WorkspaceTopBar />}
              <ErrorBoundary surface={settingsOpen ? desktopCopy("管理控制台", "Management Console") : liveRunsOpen ? desktopCopy("实时运行", "Live runs") : desktopCopy("对话区", "Conversation")} resetKey={settingsOpen ? 'settings' : liveRunsOpen ? 'live-runs' : canvasOpen ? 'canvas' : peerOpen ? (selectedPeerRoomId ? `peer-room:${selectedPeerRoomId}` : `peer:${selectedPeerId ?? 'new-room'}`) : `${view}:${view === 'sessions' ? '' : selectedBotId}`}>
                <Suspense fallback={null}>
                  {settingsOpen ? (
                    <SettingsView />
                  ) : liveRunsOpen ? (
                    <ErrorBoundary surface={desktopCopy("实时运行", "Live runs")} resetKey="live-runs">
                      <LiveRunsOverviewPanel />
                    </ErrorBoundary>
                  ) : canvasOpen ? (
                    <ErrorBoundary surface={desktopCopy("工作台", "Workspace")} resetKey="canvas">
                      <WorkspaceCanvas />
                    </ErrorBoundary>
                  ) : creatingPeerRoom ? (
                    <PeerRoomView />
                  ) : selectedPeerRoomId ? (
                    <PeerRoomView key={selectedPeerRoomId} roomId={selectedPeerRoomId} />
                  ) : selectedPeerId ? (
                    <PeerDmView key={selectedPeerId} peerId={selectedPeerId} />
                  ) : view === 'board' ? (
                    <BoardView />
                  ) : view === 'collab' && collabMemberId ? (
                    <ChatArea key={collabMemberId} botId={collabMemberId} merged />
                  ) : view === 'collab' ? (
                    <RoomView key={collabRoomId} id={collabRoomId} />
                  ) : (
                    <PaneGrid />
                  )}
                </Suspense>
              </ErrorBoundary>
            </div>
          }
          aside={
            <ErrorBoundary
              surface={desktopCopy("右侧面板", "Right-side panel")}
              resetKey={selectedPeerRoomId ? `peer-room:${selectedPeerRoomId}` : selectedBotId}
            >
              <Suspense fallback={null}>
                {peerRoomSelected && selectedPeerRoomId ? (
                  <PeerRoomInspectorPanel key={selectedPeerRoomId} roomId={selectedPeerRoomId} />
                ) : view === 'board' ? (
                  boardPicked && <ProjectDetail key={boardPicked.conversationId} project={boardPicked} highlight={boardPicked.taskId} onClose={() => setBoardPicked(undefined)} />
                ) : view === 'collab' && activeRoom ? <RoomInspectorPanel room={activeRoom} /> : <OnDemandMount open={infoOpen}><InfoPanel /></OnDemandMount>}
              </Suspense>
            </ErrorBoundary>
          }
        />
      </div>
      <OnDemandMount open={addBotOpen}>
        <AddBotDialog />
      </OnDemandMount>
      {/* GOXF 外部成员: first-run approval of a local command, asked whenever a member is called. */}
      <ExternalConfirmHost />
      <OnDemandMount open={onboardingOpen}>
        <OnboardingDialog />
      </OnDemandMount>
      <OnDemandMount open={libraryOpen}>
        <PromptLibraryDialog />
      </OnDemandMount>
      <OnDemandMount open={paletteOpen}>
        <CommandPalette />
      </OnDemandMount>
      <OnDemandMount open={pairingOpen}>
        <PeerPairingDialog />
      </OnDemandMount>
      <WorkspaceRulePromptHost />
    </>
  )
}
