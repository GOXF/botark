import type { GoxfUpdateBridge } from './goxfUpdate'
import type { GoxfDownloadBridge } from './goxfDownload'
import type { GoxfOpenFileBridge } from './goxfOpenFile'
import type { CdpBridge } from './cdpFallback'
import type { GoxfPopoutBridge } from './goxfPopout'
import type { GoxfNoticeBridge } from './goxfNotice'
import type { GoxfInAppBridge } from './goxfInApp'
import type { GoxfTrayBridge } from './goxfTray'
import type { GoxfImageBridge } from './goxfImage'
import type { GoxfProxySubsBridge } from './goxfProxySubs'
import type { RoomsBridge } from './ipc'
import type { DispatchMcpBridge } from './dispatchMcp'
import type { PublicGatewayBridge } from './publicGateway'
import type { CredentialVaultBridge } from './credentialVault'
import type { NotificationsBridge } from './notifications'
import type { OutboxBridge } from './outbox'
import type { PromptTemplatesBridge } from './promptTemplates'
import type { SchedulesBridge } from './schedules'
import type {
  TodayAuthStatus,
  TodayImportRequest,
  TodayMessagesRequest,
  TodayMessagesResult,
  TodayRpcRequest,
  TodayRpcResult,
  TodaySendRequest,
  TodaySendResult
} from './today'
import type { SlackBridge } from './slack'
import type { WorkspaceBridge } from './workspace'
import type { PortalBridge } from './workspacePortal'
import type { MuseAutoLoginRequest, MuseAutoLoginResult } from './museBatch'
import type {
  CreateWebViewRequest,
  MuseChatSessionView,
  MuseConnectorConnectResult,
  MuseConnectorView,
  MuseEnsureRequest,
  MuseFileEntryView,
  MuseHistoryMessageView,
  MuseInviteSnapshot,
  MuseMainEvent,
  MuseQuotaSnapshot,
  MuseRpcRequest,
  MuseSchedule,
  MuseSessionMutation,
  MuseSessionStatus,
  MuseTaskRun,
  MuseProxyView,
  MuseProxyConfigInput,
  MuseProxyPoolItemView,
  UpdateStatusEvent,
  WebViewBounds,
  WebViewInfo,
  OpenInPartitionRequest,
  GrokMainEvent,
  GrokOpenLoginRequest,
  GrokSetAccessTokenRequest,
  GrokAuthStatus,
  GrokAuthSessionPayload,
  GrokRpcRequest,
  GrokRpcResponse,
  HarkMainEvent,
  HarkOpenLoginRequest,
  HarkImportCredentialsRequest,
  HarkAuthStatus,
  HarkRpcRequest,
  HarkRpcResponse,
  DotMainEvent,
  DotOpenLoginRequest,
  DotAuthStatus,
  DotImportCredentialsRequest,
  DotRpcRequest,
  DotRpcResponse,
  HermesAuthStatus,
  HermesConfigureRequest,
  HermesLocalDetection,
  HermesMainEvent,
  HermesRpcRequest,
  HermesRpcResponse,
  AntigravityAuthStatus,
  AntigravityImportCredentialsRequest,
  AntigravityMainEvent,
  AntigravityOpenLoginRequest,
  AntigravityRpcRequest,
  AntigravityRpcResponse,
  AntigravitySendRequest,
  AntigravitySendResponse,
  CueAuthSessionPayload,
  CueAuthStatus,
  CueImportCredentialsRequest,
  CueMainEvent,
  CueOpenLoginRequest,
  CueRpcRequest,
  CueRpcResponse,
  DsBotAuthStatus,
  DsBotConfigureRequest,
  DsBotLocalDetection,
  DsBotMainEvent,
  DsBotRpcRequest,
  DsBotRpcResponse,
  DsBotSecretWriteRequest,
  DsBotSecretWriteResponse,
  GeminiWebAuthStatus,
  GeminiWebImportCredentialsRequest,
  GeminiWebMainEvent,
  GeminiWebOpenLoginRequest,
  GeminiWebRpcRequest,
  GeminiWebRpcResponse,
  GeminiWebSendRequest,
  GeminiWebSendResponse,
  OrcaAuthStatus,
  OrcaConfigureRequest,
  OrcaLocalDetection,
  OrcaMainEvent,
  OrcaRpcRequest,
  OrcaRpcResponse,
  SecurityVaultStatus,
  VaultStatusRequest
} from './ipc'
import type {
  MobileBridgeLiveEvent,
  MobileRelayCommand,
  MobileRoomCreateCommand,
  MobileRoomCreateResult,
  MobileRoomSendCommand,
  MobileRoomSendConclusionCommand,
  MobileRoomSendConclusionResult,
  MobileSendCommand,
  MobileSendResult,
  MobileSyncBindMode,
  MobileSyncStateView,
  MobileTranscriptExportCommand,
  MobileTranscriptExportResult,
  MobileWorkspaceSnapshot
} from './mobileSync'

/** Controls embedded platform web sessions (Electron WebContentsView). */
export interface WebViewBridge {
  /** Create (or reuse) the view for a bot + account. Does not show it. */
  create(request: CreateWebViewRequest): Promise<WebViewInfo>
  /** Show the view over the given region; hides any other attached view. */
  attach(viewId: string, bounds: WebViewBounds): Promise<WebViewInfo>
  /** Update the attached view's bounds (fire-and-forget, safe to call often). */
  resize(viewId: string, bounds: WebViewBounds): void
  /** Hide the view but keep its page and session alive. */
  detach(viewId: string): Promise<void>
  /** Close the view's page and free its resources. */
  destroy(viewId: string): Promise<void>
  /** Wipe cookies/storage for an account partition (sign out). */
  clearPartition(accountId: string): Promise<void>
  /** Navigate an existing view to a target http(s) URL (or reload if omitted). */
  navigate(viewId: string, url?: string): Promise<WebViewInfo>
  /** Open an authenticated in-app child window sharing the account's session partition & proxy. */
  openInPartition(request: OpenInPartitionRequest): Promise<void>
}

/**
 * Contract for the API the preload script exposes on `window.electron`.
 *
 * The renderer must treat it as optional: when it runs in a plain browser
 * (`npm run dev:web`) there is no preload and `window.electron` is undefined.
 */
export interface MuseBridge {
  ensure(request: MuseEnsureRequest): Promise<MuseSessionStatus>
  rpc(request: MuseRpcRequest): Promise<unknown>
  status(accountId: string): Promise<MuseSessionStatus | null>
  onEvent(listener: (event: MuseMainEvent) => void): () => void
  /** Destroy the muse view and clear the account partition. */
  signOut(accountId: string): Promise<void>
  /**
   * Open a BrowserWindow that shares the account persist partition and loads
   * muse.ai. Cookies land automatically; the window closes when hatch_sess appears.
   */
  openLogin(request: MuseEnsureRequest): Promise<MuseSessionStatus>
  /** Close an unfinished login window and wipe the account partition. */
  cancelLogin(accountId: string): Promise<void>
  /** Batch import: email one-time-code login, code read from the inbox page. */
  autoLogin(request: MuseAutoLoginRequest): Promise<MuseAutoLoginResult>
  /** Show the hidden login window (manual checkpoint). False when none is open. */
  showLogin(accountId: string): Promise<boolean>
  getQuota(accountId: string): Promise<MuseQuotaSnapshot | null>
  getBackgroundOnline?(accountId: string): Promise<boolean>
  setBackgroundOnline?(accountId: string, enabled: boolean): Promise<boolean>
  refreshQuota(accountId: string): Promise<MuseQuotaSnapshot>
  getInvite(accountId: string): Promise<MuseInviteSnapshot | null>
  refreshInvite(accountId: string): Promise<MuseInviteSnapshot>
  redeemInvite(accountId: string, code: string): Promise<{ ok: boolean; message: string; openSettings?: boolean }>
  listSchedules(accountId: string): Promise<MuseSchedule[]>
  listScheduleRuns(accountId: string, jobId?: string): Promise<MuseTaskRun[]>
  runSchedule(accountId: string, jobId: string): Promise<unknown>
  deleteSchedule(accountId: string, jobId: string): Promise<unknown>
  listSessions(accountId: string): Promise<MuseChatSessionView[]>
  mutateSession(accountId: string, mutation: MuseSessionMutation): Promise<unknown>
  startSession(accountId: string): Promise<{ sessionId: string | null }>
  loadSessionHistory(accountId: string, sessionId: string): Promise<MuseHistoryMessageView[]>
  cancelChat(accountId: string, sessionId?: string): Promise<{ ok: true }>
  listFiles(accountId: string): Promise<MuseFileEntryView[]>
  listConnectors(accountId: string): Promise<MuseConnectorView[]>
  connectConnector(accountId: string, connectorId: string): Promise<MuseConnectorConnectResult>
  disconnectConnector(accountId: string, connectorId: string): Promise<{ ok: boolean; message?: string }>
  openExternal(url: string): Promise<{ ok: true }>
  openHttps(url: string): Promise<{ ok: true }>
  selectOption(request: {
    accountId: string
    conversationId: string
    hostMessageId: string
    selectedText: string
    optionIndex: number
    widget: import('./ipc').MuseOptionWidgetView
    sessionId?: string
    /** An image_options pick: the chosen image's workspace path. */
    imagePath?: string
  }): Promise<unknown>
  previewWorkspaceFile(
    accountId: string,
    path: string,
    options?: import('./ipc').MuseWorkspaceFileRequestOptions
  ): Promise<{ path: string; mimeType: string; dataBase64: string; byteLength: number; truncated?: boolean }>
  downloadWorkspaceFile?(
    accountId: string,
    request: import('./ipc').MuseWorkspaceDownloadRequest
  ): Promise<import('./ipc').MuseWorkspaceDownloadResult>
  uploadWorkspaceFile(
    accountId: string,
    args: { filename: string; mimeType: string; dataBase64: string }
  ): Promise<{ path: string; filename: string; mimeType: string }>
  syncIdentity(accountId: string): Promise<import('./ipc').MuseIdentityView>
  getProxy(accountId: string): Promise<MuseProxyView>
  setProxy(accountId: string, config: MuseProxyConfigInput): Promise<MuseProxyView>
  listProxyPool(): Promise<MuseProxyPoolItemView[]>
  importProxyPool(
    rawText: string,
    defaultMode?: import('./ipc').MuseProxyScheme
  ): Promise<{ added: number; total: number; items: MuseProxyPoolItemView[] }>
  removeProxyPoolItem(id: string): Promise<MuseProxyPoolItemView[]>
  clearProxyPool(): Promise<MuseProxyPoolItemView[]>
  /** `keepIds`: accounts whose current binding is kept but who get no new one. `limit`: accounts per proxy, 0 = unlimited. */
  assignProxyPool(
    accountIds: string[],
    keepIds?: string[],
    limit?: number
  ): Promise<{ assignedCount: number; items: MuseProxyPoolItemView[] }>
  /** Test a pool proxy, an unsaved draft for an account, or the account's own session. */
  testProxy(target: { accountId?: string; poolId?: string; draft?: MuseProxyConfigInput }): Promise<import('./ipc').ProxyTestResult>
  /** What the OS proxy resolves to right now, e.g. `PROXY 127.0.0.1:7890` or `DIRECT`. */
  getSystemProxy(): Promise<string>
  /** Upstream #77: probe pool proxies directly (latency, exit IP, country), several at once. */
  testProxyPool(ids?: string[]): Promise<Record<string, import('./ipc').MuseProxyTestResult>>
}

export interface UpdateBridge {
  check(): Promise<{ ok: true }>
  install(): Promise<{ ok: true }>
  version(): Promise<string>
  /** Re-open the dedicated update popup for the latest known update, if any. */
  openPrompt(): Promise<{ ok: true }>
  /** Read the persisted background update-check preference (default: true). */
  getAutoCheck(): Promise<{ autoCheckForUpdates: boolean }>
  /** Persist and immediately apply the background update-check preference. */
  setAutoCheck(enabled: boolean): Promise<{ autoCheckForUpdates: boolean }>
  onEvent(listener: (event: UpdateStatusEvent) => void): () => void
}

export interface GrokBridge {
  /** Open Grok Bot PKCE login (embedded BrowserWindow by default, or OS browser when `openInBrowser: true`). */
  openLogin(request: GrokOpenLoginRequest): Promise<{ ok: true }>
  cancelLogin(accountId: string): Promise<{ ok: true }>
  /** Store a bearer token / cookie / JSON / API key for ConnectRPC. */
  setAccessToken(request: GrokSetAccessTokenRequest): Promise<GrokAuthStatus>
  clearAuth(accountId: string): Promise<GrokAuthStatus>
  authStatus(accountId: string): Promise<GrokAuthStatus>
  /** Hydrate renderer from main in-memory token store. */
  getSession(accountId: string): Promise<GrokAuthSessionPayload>
  /** ConnectRPC unary via main process (List/Send/Transcript/approvals) — avoids CORS. */
  rpc(request: GrokRpcRequest): Promise<GrokRpcResponse>
  onEvent(listener: (event: GrokMainEvent) => void): () => void
}


export interface HarkBridge {
  openLogin(request: HarkOpenLoginRequest): Promise<HarkAuthStatus>
  cancelLogin(accountId: string): Promise<HarkAuthStatus>
  authStatus(accountId: string): Promise<HarkAuthStatus>
  importCredentials(request: HarkImportCredentialsRequest): Promise<HarkAuthStatus>
  clearAuth(accountId: string): Promise<HarkAuthStatus>
  rpc(request: HarkRpcRequest): Promise<HarkRpcResponse>
  onEvent(listener: (event: HarkMainEvent) => void): () => void
}

export interface TodayBridge {
  authStatus(accountId: string): Promise<TodayAuthStatus>
  listAccounts(): Promise<TodayAuthStatus[]>
  importCredentials(request: TodayImportRequest): Promise<TodayAuthStatus>
  clearAuth(accountId: string): Promise<TodayAuthStatus>
  sendMessage(request: TodaySendRequest): Promise<TodaySendResult>
  messages(request: TodayMessagesRequest): Promise<TodayMessagesResult>
  rpc(request: TodayRpcRequest): Promise<TodayRpcResult>
  openLogin(accountId: string): Promise<TodayAuthStatus>
  cancelLogin?(accountId: string): Promise<void>
}

export interface DotBridge {
  openLogin(request: DotOpenLoginRequest): Promise<DotAuthStatus>
  cancelLogin(accountId: string): Promise<DotAuthStatus>
  authStatus(accountId: string): Promise<DotAuthStatus>
  importCredentials(request: DotImportCredentialsRequest): Promise<DotAuthStatus>
  clearAuth(accountId: string): Promise<DotAuthStatus>
  rpc(request: DotRpcRequest): Promise<DotRpcResponse>
  onEvent(listener: (event: DotMainEvent) => void): () => void
}

export interface HermesBridge {
  configure(request: HermesConfigureRequest): Promise<HermesAuthStatus>
  detectLocal(baseUrl?: string): Promise<HermesLocalDetection>
  authStatus(accountId: string): Promise<HermesAuthStatus>
  listAccounts(): Promise<HermesAuthStatus[]>
  clearAuth(accountId: string): Promise<HermesAuthStatus>
  rpc(request: HermesRpcRequest): Promise<HermesRpcResponse>
  onEvent(listener: (event: HermesMainEvent) => void): () => void
}

export interface AntigravityBridge {
  openLogin(request: AntigravityOpenLoginRequest): Promise<AntigravityAuthStatus>
  cancelLogin(accountId: string): Promise<void>
  importCredentials?(request: AntigravityImportCredentialsRequest): Promise<AntigravityAuthStatus>
  clearAuth(accountId: string): Promise<void>
  authStatus(accountId: string): Promise<AntigravityAuthStatus>
  sendMessage(request: AntigravitySendRequest): Promise<AntigravitySendResponse>
  cancelRun(accountId: string): Promise<void>
  rpc(request: AntigravityRpcRequest): Promise<AntigravityRpcResponse>
  onEvent(listener: (event: AntigravityMainEvent) => void): () => void
}

export interface GeminiWebBridge {
  openLogin(request: GeminiWebOpenLoginRequest): Promise<GeminiWebAuthStatus>
  cancelLogin(accountId: string): Promise<void>
  importCredentials(request: GeminiWebImportCredentialsRequest): Promise<GeminiWebAuthStatus>
  clearAuth(accountId: string): Promise<{ signedIn: false }>
  authStatus(accountId: string): Promise<GeminiWebAuthStatus>
  listAccounts(): Promise<string[]>
  sendMessage(request: GeminiWebSendRequest): Promise<GeminiWebSendResponse>
  cancelRun(accountId: string): Promise<void>
  rpc(request: GeminiWebRpcRequest): Promise<GeminiWebRpcResponse>
  onEvent(listener: (event: GeminiWebMainEvent) => void): () => void
}

export interface CueBridge {
  openLogin(request: CueOpenLoginRequest): Promise<CueAuthStatus>
  cancelLogin(accountId: string): Promise<CueAuthStatus>
  importCredentials(request: CueImportCredentialsRequest): Promise<CueAuthStatus>
  clearAuth(accountId: string): Promise<CueAuthStatus>
  authStatus(accountId: string): Promise<CueAuthStatus>
  getSession(accountId: string): Promise<CueAuthSessionPayload>
  rpc(request: CueRpcRequest): Promise<CueRpcResponse>
  onEvent(listener: (event: CueMainEvent) => void): () => void
}

export interface DsBotBridge {
  configure(request: DsBotConfigureRequest): Promise<DsBotAuthStatus>
  detectLocal(): Promise<DsBotLocalDetection>
  authStatus(accountId: string): Promise<DsBotAuthStatus>
  listAccounts(): Promise<DsBotAuthStatus[]>
  clearAuth(accountId: string): Promise<DsBotAuthStatus>
  rpc(request: DsBotRpcRequest): Promise<DsBotRpcResponse>
  secretWrite?(request: DsBotSecretWriteRequest): Promise<DsBotSecretWriteResponse>
  onEvent(listener: (event: DsBotMainEvent) => void): () => void
}

export interface OrcaBridge {
  configure(request: OrcaConfigureRequest): Promise<OrcaAuthStatus>
  detectLocal(request?: { binaryPath?: string; environment?: string }): Promise<OrcaLocalDetection>
  authStatus(accountId: string): Promise<OrcaAuthStatus>
  listAccounts(): Promise<OrcaAuthStatus[]>
  clearAuth(accountId: string): Promise<OrcaAuthStatus>
  rpc(request: OrcaRpcRequest): Promise<OrcaRpcResponse>
  onEvent(listener: (event: OrcaMainEvent) => void): () => void
}

export interface MobileSyncBridge {
  getState(): Promise<MobileSyncStateView>
  start(): Promise<MobileSyncStateView>
  stop(): Promise<MobileSyncStateView>
  rotatePairing(): Promise<MobileSyncStateView>
  setBindMode(mode: MobileSyncBindMode): Promise<MobileSyncStateView>
  setIncludeDirectCredentials(enabled: boolean): Promise<MobileSyncStateView>
  /** #95 方案 B: save the relay (frp) token on this computer; empty clears it. */
  setRelayToken(token: string): Promise<MobileSyncStateView>
  revokeDevice(deviceId: string): Promise<MobileSyncStateView>
  exportOfflineBundle(): Promise<
    | { canceled: true }
    | { canceled: false; filePath: string; transferKey: string; fingerprint: string }
  >
  pushSnapshot(snapshot: MobileWorkspaceSnapshot): void
  pushSnapshotPatch?(patch: import('./mobileSync').MobileWorkspaceSnapshotPatch): void
  pushEvent(event: MobileBridgeLiveEvent): void
  onStateChanged(listener: (state: MobileSyncStateView) => void): () => void
  onCommand(listener: (command: MobileRelayCommand) => void): () => void
  onSendCommand(listener: (command: MobileSendCommand) => MobileSendResult): () => void
  /** #94: answer the phone's session list / history requests (optional: older preloads lack it). */
  onQuery?(listener: (query: import('./mobileSyncSessions').MobileQuery) => Promise<import('./mobileSyncSessions').MobileQueryResult>): () => void
  /** #94: claim an option / approval before running it; the result says who answered first. */
  claim?(key: string, answer: string, label?: string): Promise<{ won: boolean; record: import('./mobileSyncSessions').InteractionRecord }>
  /** #96 MCP 控制 (desktop may change anything; the token only ever goes to the clipboard). */
  mcpUpdate?(patch: import('./mobileSyncMcp').McpSettingsPatch): Promise<MobileSyncStateView>
  mcpRotate?(): Promise<MobileSyncStateView>
  mcpCopyToken?(): Promise<boolean>
  mcpDisconnect?(clientId: string): Promise<MobileSyncStateView>
  mcpDecide?(id: string, allow: boolean, quiet: boolean): Promise<{ ok: boolean; already?: boolean }>
  onSendRoomCommand(listener: (command: MobileRoomSendCommand) => MobileSendResult): () => void
  onSendConclusionCommand?(
    listener: (command: MobileRoomSendConclusionCommand) => MobileRoomSendConclusionResult
  ): () => void
  onCreateRoomCommand?(listener: (command: MobileRoomCreateCommand) => MobileRoomCreateResult): () => void
  onDecideDecisionCommand?(
    listener: (
      command: import('./mobileSync').MobileDecisionDecideCommand
    ) => Promise<import('./mobileSync').MobileDecisionDecideResult> | import('./mobileSync').MobileDecisionDecideResult
  ): () => void
  onExportTranscriptCommand?(
    listener: (
      command: MobileTranscriptExportCommand
    ) => Promise<MobileTranscriptExportResult> | MobileTranscriptExportResult
  ): () => void
}

export interface VaultBridge {
  status(request?: VaultStatusRequest): Promise<SecurityVaultStatus>
  getSecret(key: string): Promise<string | null>
  setSecret(key: string, value: string): Promise<{ ok: boolean; encrypted: boolean; updatedAtMs: number }>
  deleteSecret(key: string): Promise<{ ok: true }>
  clearAll(): Promise<{ ok: true }>
  hardenPermissions(): Promise<{ repaired: number; status: SecurityVaultStatus }>
}

export interface BotHubBridge {
  readonly gemini?: import('./gemini').GeminiBridge
  /** GOXF 外部成员 (OpenAI-compatible API / local command). */
  readonly external?: import('./externalAgents').ExternalBridge
  readonly qwen?: import('./qwen').QwenBridge
  readonly doubao?: import('./doubao').DoubaoBridge
  /** Node-style platform string, e.g. "darwin", "win32", "linux". */
  readonly platform: string
  readonly setDisplayLocale?: (locale: import('./displayLocale').DisplayLocale) => void
  readonly onOpenSettings?: (listener: () => void) => () => void
  readonly versions: {
    readonly electron: string
    readonly chrome: string
    readonly node: string
  }
  readonly webViews: WebViewBridge
  readonly muse: MuseBridge
  readonly updates: UpdateBridge
  readonly grok: GrokBridge
  readonly hark: HarkBridge
  readonly dot: DotBridge
  readonly today?: TodayBridge
  readonly hermes: HermesBridge
  readonly antigravity: AntigravityBridge
  readonly geminiWeb?: GeminiWebBridge
  readonly cue?: CueBridge
  readonly dsBot?: DsBotBridge
  readonly orca?: OrcaBridge
  readonly mobileSync?: MobileSyncBridge
  readonly peerSync?: import('./peerSync').PeerSyncBridge
  readonly slack?: SlackBridge
  readonly workspace?: WorkspaceBridge
  readonly workspacePortal?: PortalBridge
  readonly projects?: import('./projects').ProjectsBridge
  readonly dispatchMcp?: DispatchMcpBridge
  readonly publicGateway?: PublicGatewayBridge
  readonly dispatchRuntime?: import('./dispatchMcp').DispatchRuntimeBridge
  readonly dispatchRuns?: import('./dispatchMcp').DispatchRunsBridge
  readonly credentialVault?: CredentialVaultBridge
  readonly notifications?: NotificationsBridge
  readonly schedules?: SchedulesBridge
  readonly outbox?: OutboxBridge
  readonly promptTemplates?: PromptTemplatesBridge
  readonly sidebarVisibility?: import('./sidebarVisibility').SidebarVisibilityBridge
  readonly vault?: VaultBridge
  /** GOXF fork: upstream-merge + portable self-update prompts. */
  readonly goxfUpdates?: GoxfUpdateBridge
  /** GOXF fork: streamed file downloads with progress. */
  readonly goxfDownloads?: GoxfDownloadBridge
  /** GOXF fork: open a chat file with the system (browser for HTML). */
  readonly goxfOpenFile?: GoxfOpenFileBridge
  /** GOXF GX-021 网页补充取数（默认关）。 */
  readonly goxfCdp?: CdpBridge
  /** GOXF fork: session panes popped out into their own windows. */
  readonly goxfPopout?: GoxfPopoutBridge
  readonly goxfNotice?: GoxfNoticeBridge
  /** GOXF fork: web pages in a BotArk window first, system browser on request. */
  readonly goxfInApp?: GoxfInAppBridge
  /** GOXF fork: close button hides to the tray (Windows/Linux). */
  readonly goxfTray?: GoxfTrayBridge
  readonly goxfImage?: GoxfImageBridge
  /** GOXF fork: proxy-pool subscriptions on a user-installed Mihomo kernel. */
  readonly goxfProxySubs?: GoxfProxySubsBridge
  /** GOXF: 群聊存储在主进程文件里（旧版本没有这个桥时退回 localStorage）。 */
  readonly rooms?: RoomsBridge
  readonly transcriptExport?: import('./transcriptExport').TranscriptExportBridge
  readonly tray?: import('./tray').TrayBridge
}
