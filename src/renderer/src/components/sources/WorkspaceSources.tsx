/**
 * GOXF #78 资料来源（GX-022）: bind a local folder or an SSH server to a group or a single chat,
 * confirm host fingerprints, and browse / search / open the bound files (the user's own look —
 * no approval dialog; members still go through the [TOOL] protocol and approve per call).
 * Layout follows mock v48 (src/renderer/src/mock/mocks/v48-workspace-sources.tsx).
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ChevronRight,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Unlink,
  X
} from 'lucide-react'
import type { PendingHostKey, SshBindInput, WorkspaceFileEntry, WorkspaceFilesResult, WorkspaceSourceView, WorkspaceView } from '@shared/workspace'
import { Section } from '@/components/info/Section'
import { CsvTable } from '@/components/chat/CsvTable'
import { MarkdownText } from '@/components/chat/MarkdownText'
import { TypedFileCard } from '@/components/chat/TypedFileCard'
import { fileKind } from '@/components/chat/fileKind'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { Field, TextInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { StatusBadge } from '@/components/ui/Status'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { desktopCopy as L, useDesktopLocale } from '@/lib/desktopCopy'
import { publishWorkspaceView, WORKSPACE_SYNC_EVENT } from '@/services/workspaceSources'
import { usePrefsStore } from '@/store/prefsStore'

type Kind = 'local' | 'ssh'

const errorText = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

/** The scope's WorkspaceView, kept in sync with every other panel showing the same scope. */
export function useWorkspaceView(scope: string): [WorkspaceView | undefined, (next: WorkspaceView) => void, () => void] {
  const [state, setState] = useState<WorkspaceView>()
  const refresh = useCallback(() => {
    const bridge = getBridge()?.workspace
    if (!bridge) return
    void bridge.manage(scope, { op: 'status' }).then(setState).catch(() => undefined)
  }, [scope])
  useEffect(() => {
    setState(undefined)
    refresh()
  }, [refresh])
  useEffect(() => {
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{ scope: string; state: WorkspaceView }>).detail
      if (detail?.scope === scope && detail.state) setState(detail.state)
    }
    window.addEventListener(WORKSPACE_SYNC_EVENT, onSync)
    return () => window.removeEventListener(WORKSPACE_SYNC_EVENT, onSync)
  }, [scope])
  return [state, setState, refresh]
}

function formatSize(bytes?: number): string {
  if (bytes === undefined) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/* ───────────── 指纹弹窗 ───────────── */

function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-14 shrink-0 text-[12px] text-ink-muted">{k}</span>
      <span className={cn('min-w-0 flex-1 break-all text-[13px] text-ink', mono && 'font-mono text-[12px]')}>{v}</span>
    </div>
  )
}

export function FingerprintConfirmDialog({ pending, busy, onTrust, onCancel }: {
  pending?: PendingHostKey
  busy?: boolean
  onTrust: () => void
  onCancel: () => void
}) {
  return (
    <Dialog
      open={Boolean(pending && !pending.changed)}
      onOpenChange={(o) => { if (!o) onCancel() }}
      title={L('第一次连接这台服务器', 'First connection to this server')}
      headerStart={<ShieldCheck className="ml-1 size-4 text-accent-600 dark:text-accent-400" aria-hidden />}
      className="w-[min(92vw,440px)]"
      footer={
        <>
          <Button size="md" onClick={onCancel}>{L('取消', 'Cancel')}</Button>
          <Button size="md" variant="primary" disabled={busy} onClick={onTrust}>
            {busy && <Loader2 className="animate-spin" />}
            {L('信任并连接', 'Trust and connect')}
          </Button>
        </>
      }
    >
      {pending && (
        <div className="flex flex-col gap-4 px-5 pb-1">
          <p className="text-[13px] text-ink-secondary">
            {L('核对指纹和服务器上看到的一致再继续。信任后记住它，以后指纹变了会拒绝连接。', 'Check that the fingerprint matches the server. BotArk remembers it and refuses the connection if it ever changes.')}
          </p>
          <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface px-3 py-2.5">
            <KV k={L('主机', 'Host')} v={`${pending.host}:${pending.port}`} mono />
            <KV k={L('类型', 'Type')} v={pending.keyType} />
            <KV k={L('指纹', 'Fingerprint')} v={pending.fingerprint} mono />
          </div>
          <p className="text-[12px] text-ink-muted">
            {L('在服务器上查看：', 'On the server: ')}
            <span className="break-all font-mono">ssh-keygen -lf /etc/ssh/ssh_host_{pending.keyType.toLowerCase()}_key.pub</span>
          </p>
        </div>
      )}
    </Dialog>
  )
}

export function FingerprintChangedDialog({ open, host, port, known, presented, busy, onRetrust, onClose }: {
  open: boolean
  host: string
  port: number
  known?: { keyType: string; fingerprint: string }
  presented?: { keyType: string; fingerprint: string }
  busy?: boolean
  onRetrust: () => void
  onClose: () => void
}) {
  // 「换过密钥，重新信任」 needs a second, explicit confirmation.
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!open) setConfirming(false)
  }, [open])
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose() }}
      title={L('服务器指纹变了，已拒绝连接', 'Server fingerprint changed — connection refused')}
      headerStart={<ShieldAlert className="ml-1 size-4 text-status-error-ink" aria-hidden />}
      className="w-[min(92vw,460px)]"
      footer={
        <>
          {presented && (
            <Button
              size="md"
              variant={confirming ? 'danger-confirm' : 'danger'}
              disabled={busy}
              onClick={() => (confirming ? onRetrust() : setConfirming(true))}
            >
              {busy && <Loader2 className="animate-spin" />}
              {confirming ? L('确认：信任新指纹', 'Confirm: trust the new key') : L('换过密钥，重新信任', 'Key was replaced — trust again')}
            </Button>
          )}
          <Button size="md" variant="primary" onClick={onClose}>{L('知道了', 'OK')}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-5 pb-1">
        <p className="text-[13px] text-ink-secondary">
          {L('可能是服务器重装或换了密钥，也可能有人在中间冒充。确认之前，成员读不到这台服务器。', 'The server may have been reinstalled or re-keyed — or someone may be impersonating it. Members cannot read this server until you decide.')}
        </p>
        <div className="flex flex-col gap-1.5 rounded-xl border border-status-error/30 bg-status-error/10 px-3 py-2.5">
          <KV k={L('主机', 'Host')} v={`${host}:${port}`} mono />
          {known && <KV k={L('记住的', 'Known')} v={known.fingerprint} mono />}
          {presented && <KV k={L('这次的', 'Now')} v={presented.fingerprint} mono />}
        </div>
        {confirming && (
          <p className="text-[12px] font-medium text-status-error-ink">
            {L('只有你确定服务器真的换过密钥（例如在服务器上核对过新指纹）才继续。', 'Only continue if you are sure the key was replaced (for example, you checked the new fingerprint on the server).')}
          </p>
        )}
      </div>
    </Dialog>
  )
}

/* ───────────── 绑定弹窗 ───────────── */

export function SourceBindDialog({ open, onOpenChange, scope, title, initialKind, current, onResult }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  scope: string
  title: string
  initialKind: Kind
  current?: WorkspaceSourceView
  onResult: (view: WorkspaceView) => void
}) {
  useDesktopLocale()
  const files = getBridge()?.workspace?.files
  const workspace = getBridge()?.workspace
  const [kind, setKind] = useState<Kind>(initialKind)
  const [directory, setDirectory] = useState('')
  const [localReadOnly, setLocalReadOnly] = useState(false)
  const [host, setHost] = useState('')
  const [port, setPort] = useState('22')
  const [username, setUsername] = useState('')
  const [auth, setAuth] = useState<'key' | 'password'>('key')
  const [keyPath, setKeyPath] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [password, setPassword] = useState('')
  const [root, setRoot] = useState('')
  const [sshReadOnly, setSshReadOnly] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<PendingHostKey>()

  useEffect(() => {
    if (!open) return
    setKind(initialKind)
    setError('')
    setPending(undefined)
    setPassword('')
    setPassphrase('')
    if (current?.kind === 'local') {
      setDirectory(current.label)
      setLocalReadOnly(current.readOnly)
    } else {
      setDirectory('')
      setLocalReadOnly(false)
    }
    if (current?.kind === 'ssh') {
      setHost(current.host ?? '')
      setPort(String(current.port ?? 22))
      setRoot(current.root ?? '')
      setSshReadOnly(current.readOnly)
    } else {
      setHost('')
      setPort('22')
      setRoot('')
      setSshReadOnly(true)
    }
  }, [open, initialKind, current])

  if (!workspace) return null
  const keepSaved = current?.kind === 'ssh'

  const pickDirectory = async () => {
    if (!files) return
    try {
      const res = await files(scope, { op: 'pickDirectory' })
      if (res.picked) setDirectory(res.picked)
    } catch (e) {
      setError(errorText(e))
    }
  }
  const pickKey = async () => {
    if (!files) return
    try {
      const res = await files(scope, { op: 'pickKey' })
      if (res.picked) setKeyPath(res.picked)
    } catch (e) {
      setError(errorText(e))
    }
  }

  const finish = (view: WorkspaceView) => {
    publishWorkspaceView(scope, view)
    onResult(view)
    onOpenChange(false)
  }

  const submitSsh = async (trustFingerprint?: string) => {
    const input: SshBindInput = {
      host: host.trim(),
      port: Number(port) || 22,
      username: username.trim(),
      auth,
      ...(auth === 'password' && password ? { password } : {}),
      ...(auth === 'key' && keyPath.trim() ? { privateKeyPath: keyPath.trim(), ...(passphrase ? { passphrase } : {}) } : {}),
      root: root.trim(),
      readOnly: sshReadOnly,
      ...(trustFingerprint ? { trustFingerprint } : {})
    }
    const view = await workspace.manage(scope, { op: 'bindSsh', ssh: input })
    if (view.pendingHost) {
      setPending(view.pendingHost)
      return
    }
    setPending(undefined)
    finish(view)
  }

  const submit = async (trustFingerprint?: string) => {
    setBusy(true)
    setError('')
    try {
      if (kind === 'ssh') {
        if (!root.trim()) throw new Error(L('请填写根目录', 'Enter the root folder'))
        await submitSsh(trustFingerprint)
      } else {
        if (!directory) throw new Error(L('请选择目录', 'Choose a folder'))
        const view = current?.kind === 'local' && current.label === directory
          ? await workspace.manage(scope, { op: 'setReadOnly', readOnly: localReadOnly })
          : await workspace.manage(scope, { op: 'bind', directory, readOnly: localReadOnly })
        finish(view)
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Dialog
        open={open && !pending}
        onOpenChange={(o) => { if (!o && !busy) onOpenChange(false) }}
        title={title}
        className="w-[min(92vw,460px)]"
        footer={
          <>
            <Button size="md" disabled={busy} onClick={() => onOpenChange(false)}>{L('取消', 'Cancel')}</Button>
            <Button size="md" variant="primary" disabled={busy} onClick={() => void submit()} data-testid="source-bind-submit">
              {busy && <Loader2 className="animate-spin" />}
              {kind === 'ssh' ? L('连接并绑定', 'Connect and bind') : L('绑定', 'Bind')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 overflow-y-auto px-5 pb-1">
          <SegmentedControl<Kind>
            size="md"
            fullWidth
            value={kind}
            onValueChange={setKind}
            aria-label={L('资料来源', 'Sources')}
            options={[
              { value: 'local', label: L('本机目录', 'Local folder'), icon: <HardDrive className="size-3.5" /> },
              { value: 'ssh', label: L('SSH 服务器', 'SSH server'), icon: <Server className="size-3.5" /> }
            ]}
          />
          {kind === 'local' ? (
            <>
              <div className="flex items-center gap-2">
                <TextInput value={directory} readOnly placeholder={L('还没选目录', 'No folder chosen')} aria-label={L('目录', 'Folder')} className="font-mono text-[13px]" />
                <Button size="md" className="shrink-0" onClick={() => void pickDirectory()}><FolderOpen />{L('选择', 'Choose')}</Button>
              </div>
              <ReadOnlyRow checked={localReadOnly} onChange={setLocalReadOnly} />
            </>
          ) : (
            <>
              <div className="flex gap-3">
                <Field label={L('主机', 'Host')} className="min-w-0 flex-1">
                  <TextInput value={host} onChange={(e) => setHost(e.target.value)} placeholder="10.0.8.21" aria-label={L('主机', 'Host')} />
                </Field>
                <Field label={L('端口', 'Port')} className="w-24">
                  <TextInput value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-label={L('端口', 'Port')} />
                </Field>
              </div>
              <Field label={L('用户名', 'User name')}>
                <TextInput value={username} onChange={(e) => setUsername(e.target.value)} placeholder="botark-ro" aria-label={L('用户名', 'User name')} autoComplete="off" />
              </Field>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-ui font-medium text-ink">{L('认证方式', 'Sign-in')}</span>
                  <SegmentedControl<'key' | 'password'>
                    size="sm"
                    value={auth}
                    onValueChange={setAuth}
                    aria-label={L('认证方式', 'Sign-in')}
                    options={[
                      { value: 'key', label: L('私钥（推荐）', 'Private key (recommended)') },
                      { value: 'password', label: L('密码', 'Password') }
                    ]}
                  />
                </div>
                {auth === 'key' ? (
                  <>
                    <div className="flex items-center gap-2">
                      <TextInput
                        value={keyPath}
                        onChange={(e) => setKeyPath(e.target.value)}
                        placeholder={keepSaved ? L('留空沿用已保存的私钥', 'Leave empty to keep the saved key') : '~/.ssh/id_ed25519'}
                        aria-label={L('私钥文件', 'Private key file')}
                        className="font-mono text-[13px]"
                      />
                      <Button size="md" className="shrink-0" onClick={() => void pickKey()}><KeyRound />{L('选择', 'Choose')}</Button>
                    </div>
                    <TextInput value={passphrase} onChange={(e) => setPassphrase(e.target.value)} type="password" placeholder={L('私钥口令（没有就留空）', 'Key passphrase (if any)')} aria-label={L('私钥口令', 'Key passphrase')} autoComplete="off" />
                  </>
                ) : (
                  <TextInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    type="password"
                    placeholder={keepSaved ? L('留空沿用已保存的密码', 'Leave empty to keep the saved password') : L('密码', 'Password')}
                    aria-label={L('密码', 'Password')}
                    autoComplete="off"
                  />
                )}
              </div>
              <Field label={L('根目录（必填）', 'Root folder (required)')} hint={L('成员只能看到这个目录里面，越界的路径和软链接一律拒绝', 'Members only see inside this folder; paths or links leading out are refused')}>
                <TextInput value={root} onChange={(e) => setRoot(e.target.value)} placeholder="/srv/app" aria-label={L('根目录', 'Root folder')} className="font-mono text-[13px]" />
              </Field>
              <ReadOnlyRow checked={sshReadOnly} onChange={setSshReadOnly} />
              <p className="flex items-start gap-1.5 text-[12px] text-ink-muted">
                <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
                {L('密码和私钥加密存在本机，不进提示词、不发给任何成员；成员只看到「SSH：{0}:{1}」。', 'Passwords and keys are encrypted on this computer and never go into a prompt or to a member; members only see “SSH: {0}:{1}”.', [host.trim() || L('主机', 'host'), root.trim() || '/…'])}
              </p>
            </>
          )}
          {error && <p className="text-[12px] text-status-error-ink" role="alert">{error}</p>}
        </div>
      </Dialog>
      <FingerprintConfirmDialog
        pending={pending}
        busy={busy}
        onCancel={() => { setPending(undefined); onOpenChange(false) }}
        onTrust={() => pending && void submit(pending.fingerprint)}
      />
      <FingerprintChangedDialog
        open={Boolean(pending?.changed)}
        host={pending?.host ?? ''}
        port={pending?.port ?? 22}
        known={pending?.known}
        presented={pending ? { keyType: pending.keyType, fingerprint: pending.fingerprint } : undefined}
        busy={busy}
        onClose={() => { setPending(undefined); onOpenChange(false) }}
        onRetrust={() => pending && void submit(pending.fingerprint)}
      />
    </>
  )
}

function ReadOnlyRow({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[14px] font-medium text-ink">{L('只读', 'Read-only')}</p>
        <p className="text-[12px] text-ink-muted">{L('关掉后成员才能写和改，每次写入仍要你批准', 'When off, members may write and edit; you still approve each write')}</p>
      </div>
      <SwitchPill checked={checked} onCheckedChange={onChange} aria-label={L('只读', 'Read-only')} />
    </div>
  )
}

/* ───────────── 资料来源卡 ───────────── */

function SourceCard({ source, busy, onChange, onUnbind, onShowChanged }: {
  source: WorkspaceSourceView
  busy?: boolean
  onChange: () => void
  onUnbind: () => void
  onShowChanged: () => void
}) {
  const [confirmUnbind, setConfirmUnbind] = useState(false)
  useEffect(() => {
    if (!confirmUnbind) return
    const t = setTimeout(() => setConfirmUnbind(false), 4000)
    return () => clearTimeout(t)
  }, [confirmUnbind])
  const Icon = source.kind === 'ssh' ? Server : HardDrive
  const bad = source.status === 'host-changed' || source.status === 'error'
  return (
    <div className={cn('flex flex-col gap-2 rounded-xl border p-2.5', bad ? 'border-status-error/30 bg-status-error/10' : 'border-line bg-sunken/45')} data-testid="source-card">
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium text-ink" title={source.label}>{source.label}</span>
      </div>
      <div className="flex items-center gap-1.5">
        {source.status === 'host-changed' ? (
          <button type="button" onClick={onShowChanged} className="shrink-0">
            <StatusBadge status="error" label={L('指纹不符 · 已拒连', 'Fingerprint mismatch · refused')} className="whitespace-nowrap" />
          </button>
        ) : source.status === 'error' ? (
          <StatusBadge status="error" label={L('连不上', 'Unreachable')} className="whitespace-nowrap" />
        ) : source.kind === 'local' ? (
          <StatusBadge status="online" label={L('已绑定', 'Bound')} />
        ) : source.status === 'connected' ? (
          <StatusBadge status="online" label={L('已连接', 'Connected')} />
        ) : (
          <StatusBadge status="offline" label={L('未连接', 'Not connected')} />
        )}
        {source.readOnly && !bad && (
          <span className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-hover px-2 text-[11px] font-medium text-ink-secondary">
            <Lock className="size-3" aria-hidden />{L('只读', 'Read-only')}
          </span>
        )}
        <span className="min-w-0 flex-1" />
        <Button size="sm" className="shrink-0" disabled={busy} onClick={onChange}>{L('更换', 'Change')}</Button>
        <button
          type="button"
          disabled={busy}
          title={confirmUnbind ? L('再点一次解除绑定', 'Click again to unbind') : L('解除绑定', 'Unbind')}
          aria-label={L('解除绑定', 'Unbind')}
          onClick={() => (confirmUnbind ? onUnbind() : setConfirmUnbind(true))}
          className={cn(
            'press-icon grid size-7 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-hover hover:text-status-error-ink',
            confirmUnbind && 'bg-status-error/10 text-status-error-ink'
          )}
        >
          <Unlink className="size-3.5" />
        </button>
      </div>
      {source.status === 'error' && source.error && <p className="text-[12px] text-status-error-ink">{source.error}</p>}
    </div>
  )
}

/* ───────────── 资料浏览 ───────────── */

function EntryRow({ e, active, onOpen }: { e: WorkspaceFileEntry; active?: boolean; onOpen: () => void }) {
  const kind = e.directory ? undefined : fileKind(e.name).kind
  const Icon = e.directory ? Folder : kind === 'markdown' || kind === 'text' || kind === 'table' ? FileCode : FileText
  const meta = e.directory ? (e.count !== undefined ? L('{0} 项', '{0} items', [e.count]) : '') : formatSize(e.size)
  return (
    <button type="button" onClick={onOpen} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-hover', active && 'bg-hover')}>
      <Icon className={cn('size-4 shrink-0', e.directory ? 'text-accent-600 dark:text-accent-400' : 'text-ink-muted')} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{e.name}</span>
      {meta && <span className="shrink-0 text-[11px] text-ink-muted">{meta}</span>}
      {e.directory && <ChevronRight className="size-3.5 shrink-0 text-ink-muted" aria-hidden />}
    </button>
  )
}

interface OpenFile { path: string; name: string; size: number; dataBase64: string }

function decodeUtf8(b64: string): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(base64ToBytes(b64))
  } catch {
    return undefined
  }
}

function FilePreviewDialog({ file, onClose }: { file?: OpenFile; onClose: () => void }) {
  const info = file ? fileKind(file.name) : undefined
  const text = useMemo(() => (file ? decodeUtf8(file.dataBase64) : undefined), [file])
  return (
    <Dialog open={Boolean(file)} onOpenChange={(o) => { if (!o) onClose() }} title={file?.path ?? ''} className="w-[min(92vw,760px)]">
      <div className="min-h-0 overflow-y-auto px-5 pb-5">
        {text === undefined ? (
          <p className="text-[13px] text-ink-secondary">{L('不是文本文件，请下载或用系统程序打开。', 'Not a text file — download it or open it with a system app.')}</p>
        ) : info?.kind === 'markdown' ? (
          <MarkdownText text={text} />
        ) : info?.kind === 'table' ? (
          <CsvTable text={text} tsv={file!.name.toLowerCase().endsWith('.tsv')} />
        ) : (
          <pre className="whitespace-pre-wrap break-words rounded-xl bg-sunken p-3 font-mono text-[12px] text-ink">{text}</pre>
        )}
      </div>
    </Dialog>
  )
}

function SourceBrowser({ scope, source, onCount, onStatus }: {
  scope: string
  source: WorkspaceSourceView
  onCount?: (n: number) => void
  onStatus?: () => void
}) {
  const files = getBridge()?.workspace?.files
  const [cwd, setCwd] = useState('.')
  const [entries, setEntries] = useState<WorkspaceFileEntry[]>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<WorkspaceFilesResult & { query: string }>()
  const [open, setOpen] = useState<OpenFile>()
  const [previewing, setPreviewing] = useState(false)
  const [openError, setOpenError] = useState('')
  const [opening, setOpening] = useState<string>()

  const load = useCallback(async (path: string) => {
    if (!files) return
    setLoading(true)
    setError('')
    try {
      const res = await files(scope, { op: 'browse', path })
      setEntries(res.entries ?? [])
      setCwd(res.path ?? path)
      if (path === '.') onCount?.(res.entries?.length ?? 0)
    } catch (e) {
      setError(errorText(e))
      setEntries([])
    } finally {
      setLoading(false)
      onStatus?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, scope])

  useEffect(() => {
    setFound(undefined)
    setOpen(undefined)
    if (source.status !== 'host-changed') void load('.')
    else setEntries([])
  }, [load, source.label, source.status])

  const openFile = async (path: string) => {
    if (!files) return
    setOpening(path)
    setOpenError('')
    try {
      const res = await files(scope, { op: 'peek', path })
      if (res.file) setOpen({ path, ...res.file })
    } catch (e) {
      setOpenError(errorText(e))
    } finally {
      setOpening(undefined)
    }
  }

  const find = async () => {
    const q = query.trim()
    if (!files || !q) {
      setFound(undefined)
      return
    }
    setLoading(true)
    setError('')
    try {
      setFound({ ...(await files(scope, { op: 'find', path: cwd, query: q })), query: q })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoading(false)
    }
  }

  const rootName = source.kind === 'ssh' ? source.root ?? '/' : source.label.split(/[\\/]/).filter(Boolean).pop() ?? source.label
  const crumbs = [{ label: rootName, path: '.' }, ...(cwd === '.' ? [] : cwd.split('/').map((seg, i, all) => ({ label: seg, path: all.slice(0, i + 1).join('/') })))]
  const info = open ? fileKind(open.name) : undefined

  const download = () => {
    if (!open) return
    const url = URL.createObjectURL(new Blob([base64ToBytes(open.dataBase64) as BlobPart]))
    const a = document.createElement('a')
    a.href = url
    a.download = open.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const systemOpen = async () => {
    const opener = getBridge()?.goxfOpenFile
    if (!open || !opener) return
    const res = await opener.open({ name: open.name, dataBase64: open.dataBase64 })
    if (!res.ok) setOpenError(res.error || L('打不开', 'Could not open'))
  }

  return (
    <div className="flex flex-col gap-2" data-testid="source-browser">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" aria-hidden />
        <TextInput
          value={query}
          onChange={(e) => { setQuery(e.target.value); if (!e.target.value.trim()) setFound(undefined) }}
          onKeyDown={(e) => { if (e.key === 'Enter') void find() }}
          placeholder={L('搜文件名或内容（回车）', 'Search names or contents (Enter)')}
          aria-label={L('搜索资料', 'Search files')}
          className="h-8 pl-8 text-[13px] dark:bg-main"
        />
      </div>
      <div className="flex min-w-0 items-center gap-1 text-[12px] text-ink-muted">
        {crumbs.map((c, i) => (
          <span key={c.path} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight className="size-3 shrink-0" aria-hidden />}
            <button
              type="button"
              onClick={() => { setFound(undefined); void load(c.path) }}
              className={cn('truncate font-mono hover:text-ink', i === crumbs.length - 1 && 'text-ink-secondary')}
            >{c.label}</button>
          </span>
        ))}
        {loading && <Loader2 className="ml-1 size-3 shrink-0 animate-spin" aria-hidden />}
      </div>
      {error && <p className="text-[12px] text-status-error-ink">{error}</p>}
      {found ? (
        <div className="-mx-1 flex flex-col gap-0.5">
          {!found.names?.length && !found.hits?.length && (
            <p className="px-2 py-1 text-[12px] text-ink-muted">{L('没找到「{0}」', 'Nothing matches “{0}”', [found.query])}</p>
          )}
          {found.names?.map((n) => n.endsWith('/') ? (
            <EntryRow key={'n:' + n} e={{ name: n.replace(/\/$/, ''), path: n.replace(/\/$/, ''), directory: true }} onOpen={() => { setFound(undefined); void load(n.replace(/\/$/, '')) }} />
          ) : (
            <EntryRow key={'n:' + n} e={{ name: n, path: n, directory: false }} active={open?.path === n} onOpen={() => void openFile(n)} />
          ))}
          {found.hits?.map((h) => (
            <button
              key={`h:${h.path}:${h.line}`}
              type="button"
              onClick={() => void openFile(h.path)}
              className="flex w-full min-w-0 flex-col rounded-md px-2 py-1 text-left hover:bg-hover"
            >
              <span className="truncate font-mono text-[12px] text-ink-secondary">{h.path}:{h.line}</span>
              <span className="truncate font-mono text-[12px] text-ink">{h.text.trim()}</span>
            </button>
          ))}
          {found.truncated && <p className="px-2 text-[11px] text-ink-muted">{L('结果太多，只显示前 200 处', 'Too many matches; showing the first 200')}</p>}
        </div>
      ) : (
        <div className="-mx-1 flex flex-col">
          {entries?.length === 0 && !loading && !error && <p className="px-2 py-1 text-[12px] text-ink-muted">{L('空目录', 'Empty folder')}</p>}
          {entries?.map((e) => (
            <EntryRow
              key={e.path}
              e={e}
              active={open?.path === e.path || opening === e.path}
              onOpen={() => (e.directory ? void load(e.path) : void openFile(e.path))}
            />
          ))}
        </div>
      )}
      {open && info && (
        <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
          <TypedFileCard
            name={open.name}
            info={{ ...info, fullscreen: false, previewable: info.previewable && info.kind !== 'html' && info.kind !== 'pdf' }}
            onPreview={() => setPreviewing(true)}
            onFullscreen={() => setPreviewing(true)}
            onSystemOpen={() => void systemOpen()}
            onDownload={download}
            onCancel={() => undefined}
            onReveal={() => undefined}
          />
          <button
            type="button"
            aria-label={L('关闭', 'Close')}
            onClick={() => setOpen(undefined)}
            className="absolute top-1 right-1 grid size-6 place-items-center rounded-full text-ink-muted hover:bg-hover hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}
      {openError && <p className="text-[12px] text-status-error-ink">{openError}</p>}
      <p className="text-[11px] text-ink-muted">
        {L('点开文件用聊天里的文件卡预览：Markdown / 文本在侧栏，CSV 成表格，其他下载。', 'Files open in the chat file card: Markdown / text in a viewer, CSV as a table, everything else downloads.')}
      </p>
      <FilePreviewDialog file={previewing ? open : undefined} onClose={() => setPreviewing(false)} />
    </div>
  )
}

/* ───────────── 分区：群右栏「工作区」页 / 单聊信息栏 ───────────── */

export function WorkspaceSourceSections({ scope, state, setState, variant, title }: {
  scope: string
  state: WorkspaceView | undefined
  setState: (next: WorkspaceView) => void
  variant: 'group' | 'chat'
  /** Dialog title, e.g. 「绑定资料来源 · 开发组」. */
  title?: string
}) {
  useDesktopLocale()
  const workspace = getBridge()?.workspace
  const defaultDir = usePrefsStore((s) => s.defaultProjectDir)
  const [dialog, setDialog] = useState<Kind>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [count, setCount] = useState<number>()
  const [changedOpen, setChangedOpen] = useState(false)
  const source = state?.source

  const apply = (next: WorkspaceView) => {
    setState(next)
    publishWorkspaceView(scope, next)
  }
  const act = async (fn: () => Promise<WorkspaceView>) => {
    setBusy(true)
    setError('')
    try {
      apply(await fn())
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const refreshStatus = useCallback(() => {
    if (!workspace || source?.kind !== 'ssh') return
    void workspace.manage(scope, { op: 'status' }).then((v) => {
      setState(v)
    }).catch(() => undefined)
  }, [workspace, scope, source?.kind, setState])

  if (!workspace) return null
  const dialogTitle = title ?? L('绑定资料来源', 'Bind a source')

  const bindButtons = (
    <div className="flex flex-col gap-2.5">
      <p className="text-[12px] text-ink-secondary">
        {variant === 'chat'
          ? L('绑一个目录或服务器，成员就能在这个单聊里读文件、按内容搜。没绑时不加任何提示词。', 'Bind a folder or server so the bot can read and search files in this chat. Nothing is added to prompts while unbound.')
          : L('绑一个目录或服务器，群成员就能读文件、按内容搜。', 'Bind a folder or server so members can read and search its files.')}
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="primary" disabled={busy} onClick={() => setDialog('local')}><HardDrive />{L('本机目录', 'Local folder')}</Button>
        <Button size="sm" disabled={busy} onClick={() => setDialog('ssh')}><Server />{L('SSH 服务器', 'SSH server')}</Button>
      </div>
      {defaultDir && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void act(() => workspace.manage(scope, { op: 'bind', directory: defaultDir }))}
          className="flex w-full items-center gap-2 rounded-md bg-hover px-2 py-1.5 text-left hover:bg-active"
        >
          <FolderOpen className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[12px] text-ink-secondary">
            {L('用默认项目目录', 'Use the default project folder')} <span className="font-mono">{defaultDir}</span>
          </span>
        </button>
      )}
      {error && <p className="text-[12px] text-status-error-ink">{error}</p>}
    </div>
  )

  const card = source && (
    <div className="flex flex-col gap-2">
      <SourceCard
        source={source}
        busy={busy}
        onChange={() => setDialog(source.kind)}
        onUnbind={() => void act(() => workspace.manage(scope, { op: 'unbind' }))}
        onShowChanged={() => setChangedOpen(true)}
      />
      {error && <p className="text-[12px] text-status-error-ink">{error}</p>}
    </div>
  )
  const browser = source && (
    <SourceBrowser scope={scope} source={source} onCount={setCount} onStatus={refreshStatus} />
  )

  return (
    <>
      {variant === 'group' ? (
        <>
          <Section title={L('资料来源', 'Sources')}>{source ? card : bindButtons}</Section>
          {source && <Section title={L('资料', 'Files')} count={count}>{browser}</Section>}
        </>
      ) : (
        <Section title={L('资料', 'Files')} count={source ? count : undefined}>
          {source ? <div className="flex flex-col gap-3">{card}{browser}</div> : bindButtons}
        </Section>
      )}
      <SourceBindDialog
        open={dialog !== undefined}
        onOpenChange={(o) => { if (!o) setDialog(undefined) }}
        scope={scope}
        title={dialogTitle}
        initialKind={dialog ?? 'local'}
        current={source}
        onResult={setState}
      />
      {source?.kind === 'ssh' && (
        <FingerprintChangedDialog
          open={changedOpen && source.status === 'host-changed'}
          host={source.host ?? ''}
          port={source.port ?? 22}
          known={source.known}
          presented={source.presented}
          busy={busy}
          onClose={() => setChangedOpen(false)}
          onRetrust={() => {
            const fingerprint = source.presented?.fingerprint
            if (!fingerprint) return
            void act(() => workspace.manage(scope, { op: 'retrust', fingerprint })).then(() => setChangedOpen(false))
          }}
        />
      )}
    </>
  )
}

/** Single-chat info panel section (owns its WorkspaceView). */
export function ChatSourcesSection({ botId, botName }: { botId: string; botName?: string }) {
  const scope = `chat:${botId}`
  const [state, setState] = useWorkspaceView(scope)
  return (
    <WorkspaceSourceSections
      scope={scope}
      state={state}
      setState={setState}
      variant="chat"
      title={botName ? L('绑定资料来源 · {0}', 'Bind a source · {0}', [botName]) : undefined}
    />
  )
}
