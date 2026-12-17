import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Download, ExternalLink, FolderOpen, Globe, KeyRound, Plug, RotateCw, Zap } from 'lucide-react'
import type { PublicAddressInput, PublicAddressMode } from '@shared/publicAddress'
import { headerClientConfig, type PublicGatewayRequest, type PublicGatewayStateView, type PublishEntry } from '@shared/publicGateway'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Field, TextInput as BaseInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { StatusBadge } from '@/components/ui/Status'
import { getBridge } from '@/lib/bridge'
import { desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { useT } from '@/lib/i18n'

/**
 * GOXF #122 二期：设置 →「对外发布」。一个公网地址（临时 / 固定 ngrok / 自定义），
 * 调度连接器、MCP 控制、工作区门户都挂在统一网关下。效果图 m122w-*。
 */

/** 深色下 sunken 与卡片 surface 同色，卡片里的输入框用 main 底。 */
function TextInput({ className, ...props }: React.ComponentProps<typeof BaseInput>) {
  return <BaseInput className={`dark:bg-main ${className ?? ''}`} {...props} />
}

type Client = 'chatgpt' | 'header' | 'hark'
type Snippet = 'caddy' | 'nginx' | 'frpc'

function snippetFor(kind: Snippet, base: string, port: number | undefined): string {
  const host = (() => {
    try {
      return new URL(base).host
    } catch {
      return 'mcp.example.com'
    }
  })()
  const p = port ?? 18080
  if (kind === 'caddy') return `${host} {\n  reverse_proxy 127.0.0.1:${p}\n}`
  if (kind === 'nginx') return `location / {\n  proxy_pass http://127.0.0.1:${p};\n  proxy_set_header Host $host;\n  proxy_buffering off;\n}`
  return `[[proxies]]\nname = "botark"\ntype = "http"\nlocalIP = "127.0.0.1"\nlocalPort = ${p}\ncustomDomains = ["${host}"]`
}

function Card({ title, desc, right, children }: { title: string; desc?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line/70 bg-surface p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-medium text-ink">{title}</h3>
          {desc && <p className="mt-0.5 text-[12px] text-ink-secondary">{desc}</p>}
        </div>
        {right}
      </div>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
    </section>
  )
}

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children?: ReactNode }) {
  return (
    <div className="flex gap-3">
      <div
        className={
          done
            ? 'flex size-6 shrink-0 items-center justify-center rounded-full bg-status-online/10 text-status-online-ink'
            : 'flex size-6 shrink-0 items-center justify-center rounded-full bg-sunken text-[12px] font-medium text-ink-secondary'
        }
      >
        {done ? <Check className="size-3.5" /> : n}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <div className="text-[13px] font-medium text-ink">{title}</div>
        {children}
      </div>
    </div>
  )
}

function Banner({ tone, children }: { tone: 'error' | 'ok' | 'info'; children: ReactNode }) {
  if (tone === 'error') {
    return <div role="alert" className="rounded-xl border border-status-error/30 bg-status-error/10 px-3.5 py-2.5 text-[13px] text-status-error-ink">{children}</div>
  }
  if (tone === 'ok') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-status-online/30 bg-status-online/10 px-3.5 py-2.5 text-[13px] text-status-online-ink">
        <Check className="size-4" />{children}
      </div>
    )
  }
  return <div className="rounded-xl bg-main px-3.5 py-2.5 text-[13px] text-ink-secondary">{children}</div>
}

function EntryRow({ icon, title, path, desc, hint, checked, disabled, onChange }: {
  icon: ReactNode
  title: string
  path: string
  desc: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-muted dark:bg-main [&_svg]:size-4">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-medium text-ink">{title}</span>
          <span className="font-mono text-[11px] text-ink-muted">{path}</span>
        </div>
        <div className="text-[12px] text-ink-secondary">{desc}</div>
        {hint && <div className="text-[12px] text-ink-muted">{hint}</div>}
      </div>
      <SwitchPill checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={title} />
    </div>
  )
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

export function PublicGatewaySettingsPanel() {
  useDesktopLocale()
  const tr = useT()
  const [state, setState] = useState<PublicGatewayStateView | null>(null)
  const [busy, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const [mode, setMode] = useState<PublicAddressMode>('temporary')
  const [token, setToken] = useState('')
  const [domain, setDomain] = useState('')
  const [base, setBase] = useState('')
  const [command, setCommand] = useState('')
  const [port, setPort] = useState('')
  const [snippet, setSnippet] = useState<Snippet>('frpc')
  const [client, setClient] = useState<Client>('chatgpt')
  const [copied, setCopied] = useState<string | null>(null)
  const [bridgeError, setBridgeError] = useState<string>()

  const apply = useCallback((next: PublicGatewayStateView) => {
    setState(next)
    setMode(next.address.mode)
    setDomain(next.address.ngrokDomain ?? '')
    setBase(next.address.customBaseUrl ?? '')
    setCommand(next.address.customCommand ?? '')
    setPort(next.address.localPort ? String(next.address.localPort) : '')
  }, [])

  const run = useCallback(async (request: PublicGatewayRequest, keepFields = false) => {
    const bridge = getBridge()?.publicGateway
    if (!bridge) {
      setBridgeError(tr('This feature is only available in the desktop app.'))
      return null
    }
    setBusy(true)
    try {
      const next = await bridge.request(request)
      if (keepFields) setState(next)
      else apply(next)
      return next
    } catch (error) {
      setBridgeError(error instanceof Error ? error.message : String(error))
      return null
    } finally {
      setBusy(false)
    }
  }, [apply, tr])

  useEffect(() => {
    void run({ op: 'getState' })
  }, [run])

  const addressInput = (nextMode: PublicAddressMode): PublicAddressInput => ({
    mode: nextMode,
    ...(domain.trim() ? { ngrokDomain: domain.trim() } : {}),
    ...(base.trim() ? { customBaseUrl: base.trim() } : {}),
    ...(command.trim() ? { customCommand: command.trim() } : {}),
    ...(port.trim() ? { localPort: Number(port.trim()) } : {})
  })

  const changeMode = (next: PublicAddressMode) => {
    setMode(next)
    // 自定义没填基地址时先不保存，等用户填完点「保存并测试」。
    if (next === 'custom' && !base.trim()) return
    void run({ op: 'setAddress', address: addressInput(next) }, true)
  }

  const saveAndTest = async () => {
    if (mode === 'ngrok' && token.trim()) {
      const saved = await run({ op: 'setNgrokAuthtoken', token: token.trim() }, true)
      if (!saved || saved.error) return
      setToken('')
    }
    const saved = await run({ op: 'setAddress', address: addressInput(mode) }, true)
    if (!saved || saved.error) return
    setTesting(true)
    try {
      await run({ op: 'test' }, true)
    } finally {
      setTesting(false)
    }
  }

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500)
    } catch {
      setBridgeError(tr('Copy failed.'))
    }
  }

  const togglePublish = (entry: PublishEntry, on: boolean) => {
    void run({ op: 'setPublish', entry, on }, true)
  }

  if (!state) {
    return (
      <div className="flex flex-col gap-5">
        <Header tr={tr} />
        {bridgeError && <Banner tone="error">{bridgeError}</Banner>}
      </div>
    )
  }

  const addr = state.address
  const savedMode = addr.mode
  const test = state.test
  const ready =
    savedMode === 'temporary' || (savedMode === 'ngrok' && addr.ngrokTokenSet) || (savedMode === 'custom' && Boolean(addr.customBaseUrl))
  const badge = state.gateway.running
    ? { status: 'online' as const, label: tr('Online') }
    : test && !test.ok
      ? { status: 'error' as const, label: tr('Unreachable') }
      : test?.ok
        ? { status: 'online' as const, label: tr('Reachable') }
        : ready
          ? { status: 'offline' as const, label: tr('Ready') }
          : { status: 'offline' as const, label: tr('Not configured') }
  const fixedBase = state.gateway.running ? state.gateway.publicBase : test?.ok ? test.publicBase : undefined
  const dispatch = state.entries.dispatch
  const control = state.entries.control
  const portal = state.entries.portal
  const keyUrls = [
    ...(dispatch.url ? [{ key: 'dispatch', label: tr('Dispatch connector'), url: dispatch.url }] : []),
    ...(control.url ? [{ key: 'control', label: tr('MCP control'), url: control.url }] : [])
  ]
  const preview = headerClientConfig({
    ...(dispatch.bearerUrl ? { dispatchUrl: dispatch.bearerUrl } : {}),
    ...(control.bearerUrl ? { controlUrl: control.bearerUrl } : {})
  })
  const modeOptions = [
    { value: 'temporary' as const, label: tr('Temporary') },
    { value: 'ngrok' as const, label: tr('Fixed · ngrok') },
    { value: 'custom' as const, label: tr('Custom') }
  ]
  const modeDesc: Record<PublicAddressMode, string> = {
    temporary: tr('Nothing to set up. The address changes every time, so you re-add it in ChatGPT / Dot.'),
    ngrok: tr('Sign up for ngrok for free and paste your authtoken once to get an address that never changes. Recommended.'),
    custom: tr('Use your own domain or server forwarding (frp, Caddy, a Cloudflare named tunnel, …).')
  }
  const showNgrokSetup = mode === 'ngrok' && !(savedMode === 'ngrok' && addr.ngrokTokenSet)

  return (
    <div className="flex max-w-[780px] flex-col gap-5 animate-veil-in">
      <Header tr={tr} />
      {bridgeError && <Banner tone="error">{bridgeError}</Banner>}
      {state.error && <Banner tone="error">{desktopNotice(state.error)}</Banner>}
      {state.notice && <Banner tone="info">{desktopNotice(state.notice)}</Banner>}

      <Card title={tr('Public address')} desc={tr('Pick one. Changing it stops open entries; turn them on again to apply.')} right={<StatusBadge status={badge.status} label={badge.label} />}>
        <div className="flex flex-col gap-2">
          <SegmentedControl value={mode} onValueChange={changeMode} options={modeOptions} size="md" aria-label={tr('Public address')} />
          <p className="text-[12px] text-ink-muted">{modeDesc[mode]}</p>
        </div>

        {test && (test.ok ? (
          <Banner tone="ok">{tr('Test passed: {0} ms from the public address back to this computer.', { 0: test.ms ?? 0 })}</Banner>
        ) : (
          <Banner tone="error">{desktopNotice(test.error ?? tr('Unreachable'))}</Banner>
        ))}

        {showNgrokSetup && (
          <div className="flex flex-col gap-4 rounded-xl bg-main p-4">
            <Step n={1} done={Boolean(state.ngrokBinary)} title={tr('Find the ngrok program')}>
              {state.ngrokBinary ? (
                <p className="break-all text-[12px] text-ink-muted">{tr('Found: {0}', { 0: state.ngrokBinary })}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void run({ op: 'openExternal', link: 'ngrokDownload' }, true)}><Download />{tr('Open download page')}</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run({ op: 'pickNgrokBinary' }, true)}><FolderOpen />{tr('Choose downloaded program…')}</Button>
                </div>
              )}
            </Step>
            <Step n={2} title={tr('Sign up for a free ngrok account')}>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void run({ op: 'openExternal', link: 'ngrokSignup' }, true)}><ExternalLink />{tr('Open sign-up page')}</Button>
                <span className="text-[12px] text-ink-muted">{tr('Google / GitHub sign-in works')}</span>
              </div>
            </Step>
            <Step n={3} title={tr('Copy your authtoken and paste it here')}>
              <div className="flex gap-2">
                <TextInput type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={tr('2abc… (Your Authtoken in the ngrok dashboard)')} autoComplete="off" spellCheck={false} />
                <Button size="md" variant="secondary" onClick={() => void run({ op: 'openExternal', link: 'ngrokAuthtoken' }, true)}><ExternalLink />{tr('Open authtoken page')}</Button>
              </div>
              <p className="text-[12px] text-ink-muted">
                {addr.secretsPersisted ? tr('Encrypted with the system keychain; never written to disk in plain text.') : tr('The system keychain is unavailable, so the authtoken is kept only until BotArk quits.')}
              </p>
            </Step>
            <Step n={4} title={tr('Test the connection')}>
              <div>
                <Button size="md" variant="primary" disabled={busy || testing || !token.trim() || !state.ngrokBinary} onClick={() => void saveAndTest()}>
                  <Zap />{testing ? tr('Testing…') : tr('Save and test')}
                </Button>
              </div>
            </Step>
          </div>
        )}

        {mode === 'ngrok' && !showNgrokSetup && (
          <>
            <Field label={tr('Your fixed address')} hint={tr('Your account’s dev domain; it never changes.')}>
              <div className="flex gap-2">
                <TextInput readOnly value={fixedBase ?? ''} placeholder={tr('Shown after a test or once an entry is on')} className="font-mono text-[13px]" />
                <Button size="md" variant="secondary" disabled={!fixedBase} onClick={() => fixedBase && void copy('base', fixedBase)}>
                  {copied === 'base' ? <Check /> : <Copy />}{tr('Copy')}
                </Button>
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="authtoken" hint={tr('Saved encrypted')}>
                <div className="flex gap-2">
                  <TextInput readOnly value="••••••••••••••••" />
                  <Button size="md" variant="ghost" disabled={busy} onClick={() => void run({ op: 'setNgrokAuthtoken', token: null }, true)}>{tr('Replace')}</Button>
                </div>
              </Field>
              <Field label={tr('Domain (optional)')} hint={tr('Leave blank to use the account’s default dev domain')}>
                <TextInput value={domain} onChange={(e) => setDomain(e.target.value)} onBlur={() => { if ((addr.ngrokDomain ?? '') !== domain.trim()) void run({ op: 'setAddress', address: addressInput('ngrok') }, true) }} placeholder="xxx.ngrok-free.dev" spellCheck={false} />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl bg-main px-4 py-3">
              <div>
                <div className="text-[13px] font-medium text-ink">{tr('This month')}</div>
                <div className="text-[12px] text-ink-muted">{tr('{0} requests · {1} received (counted on this computer)', { 0: state.usage.requests.toLocaleString(), 1: formatMb(state.usage.bytesIn) })}</div>
              </div>
              <Button size="sm" variant="secondary" disabled={busy || testing} onClick={() => void saveAndTest()}>
                <RotateCw />{testing ? tr('Testing…') : tr('Test again')}
              </Button>
            </div>
          </>
        )}

        {mode === 'custom' && (
          <>
            <Field label={tr('Public base URL')} hint={tr('BotArk appends paths such as /mcp/… to it')}>
              <TextInput value={base} onChange={(e) => setBase(e.target.value)} placeholder="https://mcp.example.com" spellCheck={false} />
            </Field>
            <div className="grid grid-cols-[1fr_160px] gap-3">
              <Field label={tr('Start command (optional)')} hint={tr('Starts and stops with the entries; leave blank if you keep forwarding running yourself')}>
                <TextInput value={command} onChange={(e) => setCommand(e.target.value)} placeholder='frpc -c "D:/tools/frpc.toml"' className="font-mono text-[13px]" spellCheck={false} />
              </Field>
              <Field label={tr('Local port')} hint={tr('Blank = random')}>
                <TextInput value={port} onChange={(e) => setPort(e.target.value.replace(/[^0-9]/g, ''))} placeholder="18080" inputMode="numeric" />
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-ink">{tr('Forward {0} to 127.0.0.1:{1}', { 0: base.trim() || 'https://mcp.example.com', 1: port.trim() || '18080' })}</span>
                <SegmentedControl value={snippet} onValueChange={setSnippet} size="sm" options={[{ value: 'caddy', label: 'Caddy' }, { value: 'nginx', label: 'nginx' }, { value: 'frpc', label: 'frpc' }]} aria-label={tr('Config example')} />
              </div>
              <pre className="overflow-x-auto rounded-lg bg-sunken px-3.5 py-3 font-mono text-[12px] leading-5 text-ink-secondary dark:bg-main">{snippetFor(snippet, base.trim(), port.trim() ? Number(port) : undefined)}</pre>
              {!port.trim() && <p className="text-[12px] text-ink-muted">{tr('Reverse proxies need a fixed local port; fill in Local port above.')}</p>}
            </div>
            <div>
              <Button size="md" variant="primary" disabled={busy || testing || !base.trim()} onClick={() => void saveAndTest()}>
                <Zap />{testing ? tr('Testing…') : tr('Save and test')}
              </Button>
            </div>
          </>
        )}

        {mode === 'temporary' && (
          <div>
            <Button size="sm" variant="secondary" disabled={busy || testing} onClick={() => void saveAndTest()}>
              <Zap />{testing ? tr('Testing…') : tr('Test')}
            </Button>
          </div>
        )}
      </Card>

      <Card
        title={tr('Which entries to publish')}
        desc={tr('Only entries that are on can be reached from the internet; every other path returns 404.')}
        right={state.gateway.running ? <StatusBadge status="online" label={tr('Gateway online')} /> : undefined}
      >
        <div className="flex flex-col divide-y divide-line">
          <EntryRow
            icon={<Plug />}
            title={tr('Dispatch connector')}
            path="/mcp/…"
            desc={tr('ChatGPT / Dot delegate tasks to the Grok Bot agents you allowed')}
            hint={dispatch.allowedCount === 0 ? tr('Check at least one agent in Dot MCP Connector first') : dispatch.running ? tr('Closes after 15 idle minutes') : undefined}
            checked={dispatch.running}
            disabled={busy || (!dispatch.running && dispatch.allowedCount === 0)}
            onChange={(on) => togglePublish('dispatch', on)}
          />
          <EntryRow
            icon={<KeyRound />}
            title={tr('MCP control')}
            path="/control/…"
            desc={tr('Claude, Hark and others drive BotArk (Mobile Sync → MCP control)')}
            hint={control.error ? desktopNotice(control.error) : control.published && !control.available ? tr('Goes online while Mobile Sync is running') : control.published ? tr('Stays online while the switch is on') : undefined}
            checked={control.published}
            disabled={busy}
            onChange={(on) => togglePublish('control', on)}
          />
          <EntryRow
            icon={<Globe />}
            title={tr('Workspace portal')}
            path="/portal/…"
            desc={tr('Web pages Hark uses to read and write workspace files')}
            hint={portal.published ? tr('{0} portal(s) open now; opened from the chat', { 0: portal.open }) : tr('Off: portals keep using a temporary tunnel of their own')}
            checked={portal.published}
            disabled={busy}
            onChange={(on) => togglePublish('portal', on)}
          />
        </div>
      </Card>

      <Card title={tr('Add to a client')} desc={tr('What to paste, per client.')}>
        <SegmentedControl
          value={client}
          onValueChange={setClient}
          size="md"
          options={[{ value: 'chatgpt', label: 'ChatGPT / Dot' }, { value: 'header', label: 'Claude / Cursor / Codex' }, { value: 'hark', label: 'Hark' }]}
          aria-label={tr('Client')}
        />
        {keyUrls.length === 0 && client !== 'hark' && <Banner tone="info">{tr('Turn on an entry above and the address to paste appears here.')}</Banner>}
        {(client === 'chatgpt' || client === 'hark') && keyUrls.map((item) => (
          <Field key={item.key} label={tr('{0} address (contains a private key; keep it private)', { 0: item.label })}>
            <div className="flex gap-2">
              <TextInput readOnly value={item.url} className="font-mono text-[13px]" />
              <Button size="md" variant="secondary" onClick={() => void copy(item.key, item.url)}>{copied === item.key ? <Check /> : <Copy />}{tr('Copy')}</Button>
              <Button size="md" variant="ghost" disabled={busy} onClick={() => void run({ op: 'rotatePathKey', entry: item.key as 'dispatch' | 'control' }, true)}><RotateCw />{tr('New key')}</Button>
            </div>
          </Field>
        ))}
        {client === 'chatgpt' && keyUrls.length > 0 && (
          <>
            <Banner tone="info">{tr('Settings → Apps & Connectors → Advanced → Developer mode → Create; paste the address and set authentication to “No authentication”.')}</Banner>
            <div>
              <Button size="md" variant="secondary" onClick={() => void run({ op: 'openExternal', link: 'chatgptConnectors' }, true)}><ExternalLink />{tr('Open ChatGPT settings')}</Button>
            </div>
          </>
        )}
        {client === 'header' && keyUrls.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-medium text-ink">{tr('Config snippet (mcp.json)')}</span>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run({ op: 'copyHeaderConfig' }, true)}><Copy />{tr('Copy with tokens')}</Button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-sunken px-3.5 py-3 font-mono text-[12px] leading-5 text-ink-secondary dark:bg-main">{preview}</pre>
            <p className="text-[12px] text-ink-muted">{tr('Clients that can send headers use Bearer and an address without the key. The copied config fills in the real tokens.')}</p>
          </div>
        )}
        {client === 'hark' && (
          <p className="text-[12px] text-ink-muted">{tr('For files, open the workspace portal from the chat and send Hark the link. The MCP addresses above can also be added to Hark directly.')}</p>
        )}
      </Card>
    </div>
  )
}

function Header({ tr }: { tr: ReturnType<typeof useT> }) {
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">{tr('Publish to the internet')}</h2>
        <span className="inline-flex h-5 items-center rounded-full bg-accent-50 px-2 text-[11px] font-medium text-accent-700 dark:text-accent-400">{tr('New')}</span>
      </div>
      <p className="mt-1 text-[13px] text-ink-secondary">
        {tr('Let ChatGPT, Dot, Claude, Hark and others reach BotArk on this computer. All three entries share one public address.')}
      </p>
    </div>
  )
}
