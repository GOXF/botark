export interface WorkspaceTool {
  name: string
  description?: string
  inputSchema: { type: 'object'; [key: string]: unknown }
}

export type McpTransportType = 'stdio' | 'streamable-http' | 'sse'
export type McpConfigScope = 'global' | 'scope'
export type McpServerSource = 'manual' | 'import' | 'detected' | 'hermes'

/** Thrown when the user declines an MCP approval dialog. Kept byte-stable for IPC callers. */
export const MCP_USER_CANCELED_MESSAGE = '用户已取消本次操作'

export interface McpServerConfigInput {
  name: string
  transport?: McpTransportType | 'auto'
  command?: string
  args?: string[]
  env?: Record<string, string>
  cwd?: string
  url?: string
  headers?: Record<string, string>
  enabled?: boolean
  targetScope?: McpConfigScope
  keepExistingSecrets?: boolean
}

export interface WorkspaceServerView {
  name: string
  running: boolean
  enabled?: boolean
  /** Explicit user consent to start this server on launch (never inferred from imported configs). */
  autoStart?: boolean
  needsConfig?: boolean
  transport?: McpTransportType | 'auto'
  resolvedTransport?: McpTransportType
  command?: string
  args?: string[]
  url?: string
  cwd?: string
  envKeys?: string[]
  headerKeys?: string[]
  toolCount?: number
  lastError?: string
  source?: McpServerSource
  scope?: McpConfigScope
}

export interface DetectedMcpConfig {
  path: string
  label: string
  origin: 'workspace' | 'user'
  serverCount: number
  serverNames: string[]
  newServerNames: string[]
  parseError?: string
}

export interface WorkspaceOptimizeReport {
  completedAtMs: number
  directory?: string
  trusted: boolean
  scannedFiles: number
  detectedFiles?: string[]
  importedServers: string[]
  skippedExisting: string[]
  skippedShadowed?: string[]
  malformedFiles?: Array<{ path: string; error: string }>
  startedServers: string[]
  failedServers: Array<{ name: string; error: string }>
  totalTools: number
  ready: boolean
  hermes?: {
    homeFound: boolean
    envFound: boolean
    configYamlPath?: string
    configuredAccounts: number
    loopbackState: 'active' | 'stale' | 'unconfigured'
  }
  summary: string
}

export type WorkspaceApprovalKind = 'start' | 'mcp' | 'file'

export interface WorkspaceApprovalView {
  id: string
  kind: WorkspaceApprovalKind
  ownerScope?: McpConfigScope
  serverName?: string
  tool?: string
  recipient?: string
  path?: string
}

export type WorkspaceRequest =
  | { op: 'status' | 'unbind' | 'dispose' }
  | { op: 'clearApprovals'; all?: boolean }
  | { op: 'bind'; directory?: string; readOnly?: boolean }
  /** GOXF #78: bind an SSH server (SFTP) instead of a local folder. */
  | { op: 'bindSsh'; ssh: SshBindInput }
  /** GOXF #78: the key changed on purpose — trust the newly presented fingerprint (second confirm in the UI). */
  | { op: 'retrust'; fingerprint: string }
  | { op: 'setReadOnly'; readOnly: boolean }
  /** GOXF #78: connect now so the source card can say 已连接 / 指纹不符. */
  | { op: 'checkSource' }
  /** GOXF #78: a new group / handoff target takes the source of `from` (or the default folder) when it has none. */
  | { op: 'inherit'; from?: string | string[]; fallbackDirectory?: string }
  | { op: 'import'; targetScope?: McpConfigScope; autoStart?: boolean }
  | { op: 'upsert' | 'update'; previousName?: string; server: McpServerConfigInput; autoStart?: boolean }
  | { op: 'remove'; server: string; targetScope?: McpConfigScope }
  | { op: 'importJson'; rawJson: string; targetScope?: McpConfigScope; autoStart?: boolean }
  | { op: 'start' | 'stop' | 'restart'; server: string; targetScope?: McpConfigScope }
  | { op: 'detectConfigs'; includeUserConfigs?: boolean }
  | {
      op: 'optimizeReady'
      directory?: string
      autoStart?: boolean
      includeUserConfigs?: boolean
      selectedPaths?: string[]
      bindIfMissing?: boolean
    }
  | {
      op: 'run'
      tool: string
      args: Record<string, unknown>
      recipient: string
      caller?: { botId?: string; accountId?: string }
    }
  | { op: 'hermes'; accountId: string; configPath?: string }

/** GOXF #78 资料来源 as the UI (and, via label only, members) see it. Never carries a user name or secret. */
export interface WorkspaceSourceView {
  kind: 'local' | 'ssh'
  /** Local: the folder. SSH: 「SSH：host:/root」. */
  label: string
  readOnly: boolean
  /** ready = bound, not checked yet; connected = SSH link up; host-changed = refused; error = last attempt failed. */
  status: 'ready' | 'connected' | 'host-changed' | 'error'
  error?: string
  host?: string
  port?: number
  root?: string
  /** host-changed: the remembered and the newly presented key. */
  known?: { keyType: string; fingerprint: string }
  presented?: { keyType: string; fingerprint: string }
}

/** First connection (or a changed key while binding): the key the user must confirm. */
export interface PendingHostKey {
  host: string
  port: number
  keyType: string
  fingerprint: string
  changed?: boolean
  known?: { keyType: string; fingerprint: string }
}

export interface SshBindInput {
  host: string
  port: number
  username: string
  auth: 'key' | 'password'
  password?: string
  /** Picked with files({ op: 'pickKey' }); main reads it, the key text never crosses IPC back. */
  privateKeyPath?: string
  passphrase?: string
  root: string
  readOnly: boolean
  /** The fingerprint the user just confirmed in the first-connect dialog. */
  trustFingerprint?: string
}

export interface WorkspaceView {
  source?: WorkspaceSourceView
  pendingHost?: PendingHostKey
  directory?: string
  trusted?: boolean
  persistedCount?: number
  servers: WorkspaceServerView[]
  tools: WorkspaceTool[]
  rememberedApprovals?: WorkspaceApprovalView[]
  detectedConfigs?: DetectedMcpConfig[]
  lastReport?: WorkspaceOptimizeReport
  canceled?: boolean
  importedCount?: number
}

/** GOXF #78 「资料」 browser: the user's own look at the bound source (no member, no approval dialog). */
export type WorkspaceFilesRequest =
  | { op: 'browse'; path: string }
  | { op: 'peek'; path: string }
  | { op: 'find'; path: string; query: string }
  | { op: 'pickDirectory' }
  | { op: 'pickKey' }

export interface WorkspaceFileEntry {
  name: string
  /** Relative to the source root, POSIX separators. */
  path: string
  directory: boolean
  size?: number
  /** Local folders: how many entries the folder holds. */
  count?: number
}

export interface WorkspaceFilesResult {
  path?: string
  entries?: WorkspaceFileEntry[]
  file?: { name: string; size: number; dataBase64: string }
  names?: string[]
  hits?: Array<{ path: string; line: number; text: string }>
  truncated?: boolean
  picked?: string
}

export interface WorkspaceBridge {
  manage(scope: string, request: Exclude<WorkspaceRequest, { op: 'run' }>): Promise<WorkspaceView>
  run(
    scope: string,
    tool: string,
    args: Record<string, unknown>,
    recipient: string,
    caller?: { botId?: string; accountId?: string }
  ): Promise<string>
  files?(scope: string, request: WorkspaceFilesRequest): Promise<WorkspaceFilesResult>
}

export const WORKSPACE_CHANNEL = 'botark:workspace'
export const WORKSPACE_FILES_CHANNEL = 'botark:workspace-files'
/** Largest file the 「资料」 browser opens (preview / download / system open). */
export const WORKSPACE_PEEK_MAX_BYTES = 8 * 1024 * 1024
