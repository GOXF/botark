import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MuseProxyConfigInput, MuseProxyPoolItemView, MuseProxyScheme, MuseProxyView, ProxyTestResult } from '@shared/ipc'
import { EmptyLine, Section } from '@/components/info/Section'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Select } from '@/components/ui/Select'
import { RefreshButton } from '@/components/muse/RefreshButton'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { t } from '@/lib/i18n'
import { useBotStore } from '@/store/botStore'

type Kind = 'direct' | 'system' | 'proxy'
const KIND_LABEL: Record<Kind, () => string> = {
  direct: () => desktopCopy('真直连', 'Direct'),
  system: () => desktopCopy('跟随系统', 'System'),
  proxy: () => desktopCopy('代理', 'Proxy')
}
const SCHEMES: Array<{ value: MuseProxyScheme; label: string }> = [
  { value: 'socks5', label: 'SOCKS5' },
  { value: 'socks5h', label: 'SOCKS5H' },
  { value: 'http', label: 'HTTP' },
  { value: 'https', label: 'HTTPS' }
]
const schemeLabel = (m: MuseProxyScheme) => SCHEMES.find((x) => x.value === m)?.label ?? m
const CUSTOM = '__custom__'

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function isValidPort(raw: string | undefined): boolean {
  if (!raw || !/^\d+$/.test(raw)) return false
  const port = Number(raw)
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

export function validateProxyDraft(input: MuseProxyConfigInput): string | undefined {
  // GOXF: 真直连 / 跟随系统 and pool entries carry no host of their own.
  if (input.mode === 'direct' || input.mode === 'system' || input.poolId) return undefined
  const rawHost = input.host?.trim() ?? ''
  const port = input.port ?? (input.mode === 'https' ? 443 : input.mode === 'http' ? 80 : undefined)
  const portError = t('Proxy host and port (1–65535) are required')
  if (!rawHost) return portError
  // Reject unparsed proxy URLs or `host:port` strings (e.g. `http://127.0.0.1:70000`)
  // instead of letting a defaulted port 80/443 carry them to main's generic host error.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(rawHost) || rawHost.includes('@') || (rawHost.includes(':') && !/^\[[^\]]+\]$/.test(rawHost))) {
    if (!parseInlineProxyInput(rawHost, input.mode)) {
      const authority = rawHost.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^[^@]*@/, '')
      return /:\d*(?:[/?#]|$)/.test(authority) ? portError : t('Invalid proxy host')
    }
  }
  if (/[\s/@\\?#]/.test(rawHost)) return t('Invalid proxy host')
  if (!Number.isInteger(port) || (port ?? 0) < 1 || (port ?? 0) > 65535) {
    return portError
  }
  return undefined
}

/**
 * Smart parser when a user pastes a complete proxy URL (`https://user:pass@host:port`,
 * `socks5://host:port`, or `host:port:user:pass`) into the Host input box.
 */
export function parseInlineProxyInput(
  raw: string,
  fallbackMode: MuseProxyScheme = 'http'
): {
  mode: MuseProxyScheme
  host: string
  port?: string
  username?: string
  password?: string
} | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const schemeMatch = /^(https?|socks5h?|socks):\/\/(.+)$/i.exec(trimmed)
  if (schemeMatch) {
    const rawScheme = schemeMatch[1]!.toLowerCase()
    const mode: MuseProxyScheme =
      rawScheme === 'https'
        ? 'https'
        : rawScheme === 'http'
          ? 'http'
          : rawScheme === 'socks5h'
            ? 'socks5h'
            : 'socks5'
    const rest = schemeMatch[2]!.replace(/[/?#].*$/, '')
    const atIdx = rest.lastIndexOf('@')
    const hostPort = atIdx >= 0 ? rest.slice(atIdx + 1) : rest
    const authPart = atIdx >= 0 ? rest.slice(0, atIdx) : ''
    if (!hostPort) return null

    let host = hostPort
    let port: string | undefined
    let extraUser: string | undefined
    let extraPass: string | undefined

    if (hostPort.startsWith('[')) {
      const closeIdx = hostPort.indexOf(']')
      if (closeIdx <= 1) return null
      host = hostPort.slice(0, closeIdx + 1)
      const tail = hostPort.slice(closeIdx + 1)
      if (tail.startsWith(':')) {
        const parts = tail.slice(1).split(':')
        if (parts[0] !== undefined) {
          if (!isValidPort(parts[0])) return null
          port = parts[0]
        }
        if (parts.length > 1) extraUser = parts[1]
        if (parts.length > 2) extraPass = parts.slice(2).join(':')
      } else if (tail) {
        return null
      }
    } else {
      const parts = hostPort.split(':')
      host = parts[0]!.trim()
      if (parts.length >= 2 && parts[1] !== undefined) {
        if (!isValidPort(parts[1])) return null
        port = parts[1]
        if (parts.length > 2) extraUser = parts[2]
        if (parts.length > 3) extraPass = parts.slice(3).join(':')
      }
    }

    if (!port && mode === 'https') port = '443'
    if (!port && mode === 'http') port = '80'

    let username: string | undefined
    let password: string | undefined
    if (authPart) {
      const cIdx = authPart.indexOf(':')
      username = cIdx >= 0 ? safeDecode(authPart.slice(0, cIdx)) : safeDecode(authPart)
      password = cIdx >= 0 ? safeDecode(authPart.slice(cIdx + 1)) : undefined
    } else if (extraUser) {
      username = safeDecode(extraUser)
      password = extraPass ? safeDecode(extraPass) : undefined
    }

    if (!host) return null
    return { mode, host, port, username, password }
  }

  // `host:port:user:pass` or `user:pass@host:port` pasted into Host field
  if (trimmed.includes('@')) {
    const atIdx = trimmed.lastIndexOf('@')
    const authPart = trimmed.slice(0, atIdx)
    const hostPort = trimmed.slice(atIdx + 1)
    const colonIdx = hostPort.lastIndexOf(':')
    if (colonIdx <= 0) return null
    const h = hostPort.slice(0, colonIdx).trim()
    const p = hostPort.slice(colonIdx + 1).trim()
    if (!h || !isValidPort(p)) return null
    const cIdx = authPart.indexOf(':')
    return {
      mode: fallbackMode,
      host: h,
      port: p,
      username: cIdx >= 0 ? safeDecode(authPart.slice(0, cIdx)) : safeDecode(authPart),
      password: cIdx >= 0 ? safeDecode(authPart.slice(cIdx + 1)) : undefined
    }
  }

  if (!trimmed.startsWith('[')) {
    const parts = trimmed.split(':')
    if (parts.length >= 2 && parts[1] !== undefined && /^\d+$/.test(parts[1])) {
      if (!parts[0]!.trim() || !isValidPort(parts[1])) return null
      return {
        mode: fallbackMode,
        host: parts[0]!.trim(),
        port: parts[1]!.trim(),
        username: parts[2]?.trim() || undefined,
        password: parts.length > 3 ? parts.slice(3).join(':') : undefined
      }
    }
  }

  return null
}

/**
 * 网络代理 for one account on any platform: 真直连 / 跟随系统 / 代理 (pool entry or 自定义).
 * Applies to the account's session partition and its Node-side transport; passwords stay in the keychain.
 * Upstream #227: remount per account so drafts never leak across accounts, ignore stale reads,
 * validate host/port locally, and keep Save/Test usable when Refresh races an in-flight call.
 */
export function ProxySection({ accountId }: { accountId: string }) {
  return <AccountProxySection key={accountId} accountId={accountId} />
}

function AccountProxySection({ accountId }: { accountId: string }) {
  useDesktopLocale()
  const platformId = useBotStore((s) => s.accounts[accountId]?.platformId)
  const [view, setView] = useState<MuseProxyView | null>(null)
  const [pool, setPool] = useState<MuseProxyPoolItemView[]>([])
  const [systemProxy, setSystemProxy] = useState<string>()
  const [kind, setKind] = useState<Kind>('system')
  const [choice, setChoice] = useState<string>(CUSTOM)
  const [scheme, setScheme] = useState<MuseProxyScheme>('socks5')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [savedKey, setSavedKey] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState<ProxyTestResult>()
  const [error, setError] = useState<string>()
  const [hint, setHint] = useState<string>()
  const refreshRequest = useRef(0)
  const mutationRequest = useRef(0)
  const mutating = useRef(false)
  const mounted = useRef(false)

  useLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const draft = useMemo((): MuseProxyConfigInput => {
    if (kind !== 'proxy') return { mode: kind }
    const item = pool.find((p) => p.id === choice)
    if (item) return { mode: item.mode, poolId: item.id }
    return {
      mode: scheme,
      host: host.trim() || undefined,
      port: port.trim() ? Number(port) : scheme === 'https' ? 443 : scheme === 'http' ? 80 : undefined,
      username: username.trim() || undefined,
      password: password || undefined
    }
  }, [kind, choice, pool, scheme, host, port, username, password])

  /** Load the saved setting and the pool. `force` lets a save re-read even while it holds the mutation lock. */
  const load = useCallback(async (force = false) => {
    if (!mounted.current || (!force && mutating.current)) return
    const muse = getBridge()?.muse
    if (!muse?.getProxy) {
      setView(null)
      return
    }
    const version = ++refreshRequest.current
    const current = () => mounted.current && refreshRequest.current === version && (force || !mutating.current)
    setLoading(true)
    setError(undefined)
    try {
      const [next, items] = await Promise.all([
        muse.getProxy(accountId),
        muse.listProxyPool ? muse.listProxyPool() : Promise.resolve([] as MuseProxyPoolItemView[])
      ])
      if (!current()) return
      void muse.getSystemProxy?.().then((v) => { if (mounted.current) setSystemProxy(v) }, () => undefined)
      const bound = items.find((p) => p.assignedAccountIds.includes(accountId))
      const isProxy = next.mode !== 'direct' && next.mode !== 'system'
      setView(next)
      setPool(items)
      setKind(isProxy ? 'proxy' : (next.mode as Kind))
      setChoice(bound?.id ?? (isProxy || items.length === 0 ? CUSTOM : items[0]!.id))
      if (isProxy) setScheme(next.mode as MuseProxyScheme)
      setHost(next.host || '')
      setPort(next.port != null ? String(next.port) : '')
      setUsername(next.username || '')
      setPassword('')
      setSavedKey(
        JSON.stringify(
          !isProxy
            ? { mode: next.mode }
            : bound
              ? { mode: bound.mode, poolId: bound.id }
              : { mode: next.mode, host: next.host, port: next.port, username: next.username }
        )
      )
    } catch (err) {
      if (current()) setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (mounted.current && refreshRequest.current === version) setLoading(false)
    }
  }, [accountId])

  useEffect(() => {
    setTest(undefined)
    void load()
    return () => {
      refreshRequest.current++
      mutationRequest.current++
      mutating.current = false
    }
  }, [load])

  const handleHostChange = (rawValue: string) => {
    setTest(undefined)
    if (rawValue.includes('://') || rawValue.includes('@') || (rawValue.split(':').length >= 2 && /:\d+/.test(rawValue))) {
      const parsed = parseInlineProxyInput(rawValue, scheme)
      if (parsed) {
        setScheme(parsed.mode)
        setHost(parsed.host)
        if (parsed.port) setPort(parsed.port)
        if (parsed.username !== undefined) setUsername(parsed.username)
        if (parsed.password !== undefined) setPassword(parsed.password)
        return
      }
    }
    setHost(rawValue)
  }

  const dirty = JSON.stringify(draft) !== savedKey || Boolean(password)

  const runTest = async () => {
    const muse = getBridge()?.muse
    if (!muse?.testProxy || testing || saving) return
    if (dirty) {
      const validationError = validateProxyDraft(draft)
      if (validationError) {
        setError(validationError)
        setTest(undefined)
        return
      }
    }
    const version = ++mutationRequest.current
    const current = () => mounted.current && mutationRequest.current === version
    mutating.current = true
    setTesting(true)
    setError(undefined)
    setTest(undefined)
    try {
      // Saved setting: test the account's own session; unsaved choice: test the draft.
      const res = await muse.testProxy(dirty ? { accountId, draft } : { accountId })
      if (current()) setTest(res)
    } catch (err) {
      if (current()) setTest({ ok: false, error: err instanceof Error ? err.message : String(err) })
    } finally {
      if (current()) mutating.current = false
      if (mounted.current) setTesting(false)
    }
  }

  const save = async () => {
    const muse = getBridge()?.muse
    if (!muse?.setProxy || saving || testing) return
    const validationError = validateProxyDraft(draft)
    if (validationError) {
      setError(validationError)
      setHint(undefined)
      return
    }
    const version = ++mutationRequest.current
    const current = () => mounted.current && mutationRequest.current === version
    mutating.current = true
    setSaving(true)
    setError(undefined)
    setHint(undefined)
    try {
      await muse.setProxy(accountId, draft)
      if (!current()) return
      await load(true)
      if (!current()) return
      setHint(
        platformId === 'meta-muse'
          ? t('Proxy saved — reconnect Muse to apply WSS fully')
          : desktopCopy('已保存并立即生效（密码存钥匙串，读不出时阻断直连防泄漏）', 'Saved and applied. Passwords stay in the Keychain; direct connections are blocked if they can’t be read.')
      )
    } catch (err) {
      if (current()) setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (current()) mutating.current = false
      if (mounted.current) setSaving(false)
    }
  }

  if (!getBridge()?.muse?.getProxy) {
    return (
      <Section title={desktopCopy('网络代理', 'Network proxy')}>
        <EmptyLine>{t('Proxy settings require the Electron app')}</EmptyLine>
      </Section>
    )
  }

  const savedKind: Kind | undefined = !view ? undefined : view.mode === 'direct' || view.mode === 'system' ? view.mode : 'proxy'
  const sys = systemProxy?.split(';')[0]?.trim()
  const sysText =
    !sys || sys === 'DIRECT'
      ? desktopCopy('走系统代理；系统现在没开代理，等同直连。', 'Follows the system proxy; none is set right now, so this is direct.')
      : desktopCopy(
          '走系统代理（现在是 {0}），系统没开代理时就是直连。',
          'Follows the system proxy (now {0}); direct when the system has none.',
          [sys.replace(/^\S+\s+/, '')]
        )

  return (
    <Section
      title={desktopCopy('网络代理', 'Network proxy')}
      tag={savedKind && KIND_LABEL[savedKind]()}
      action={<RefreshButton loading={loading} disabled={saving || testing} onClick={() => void load()} />}
    >
      {error && <p className="pb-1 text-[12px] text-status-error">{desktopNotice(error)}</p>}
      {hint && <p className="pb-1 text-[12px] text-ink-secondary">{desktopNotice(hint)}</p>}
      <div className="flex flex-col gap-2.5">
        <SegmentedControl<Kind>
          fullWidth
          size="xs"
          aria-label={desktopCopy('网络代理方式', 'Network proxy mode')}
          value={kind}
          onValueChange={(next) => {
            setKind(next)
            setTest(undefined)
          }}
          options={(['direct', 'system', 'proxy'] as const).map((k) => ({ value: k, label: KIND_LABEL[k]() }))}
        />
        {kind === 'direct' && <p className="text-[12px] text-ink-muted">{desktopCopy('完全不走任何代理，也不走系统代理。', 'No proxy at all, not even the system proxy.')}</p>}
        {kind === 'system' && <p className="text-[12px] text-ink-muted">{sysText}</p>}
        {kind === 'proxy' && (
          <>
            <Select
              size="sm"
              value={choice}
              onValueChange={(next) => {
                setChoice(next)
                setTest(undefined)
              }}
              options={[
                ...pool.map((p) => ({
                  value: p.id,
                  // GOXF v20: subscription entries show their node, not the local Mihomo port.
                  label: p.sub
                    ? `${p.sub.name} · ${p.sub.group ? desktopCopy('分组', 'Group') : p.sub.protocol} · ${p.sub.source} · ${desktopCopy('{0} 个账号', '{0} accounts', [p.assignedAccountIds.length])}`
                    : `${p.host}:${p.port} · ${schemeLabel(p.mode)} · ${desktopCopy('{0} 个账号', '{0} accounts', [p.assignedAccountIds.length])}`
                })),
                { value: CUSTOM, label: desktopCopy('自定义…', 'Custom…') }
              ]}
            />
            {choice === CUSTOM && (
              <>
                <div className="grid grid-cols-[96px_1fr_72px] gap-1.5">
                  <Select
                    size="sm"
                    value={scheme}
                    onValueChange={(next) => {
                      setScheme(next)
                      setTest(undefined)
                      if (next === 'https' && !port.trim()) setPort('443')
                    }}
                    options={SCHEMES}
                    aria-label={desktopCopy('协议', 'Protocol')}
                  />
                  <TextInput
                    value={host}
                    onChange={(e) => handleHostChange(e.target.value)}
                    placeholder={desktopCopy('地址，或粘贴完整代理链接', 'Host, or paste a full proxy link')}
                    aria-label={t('Host')}
                  />
                  <TextInput
                    value={port}
                    onChange={(e) => {
                      setPort(e.target.value)
                      setTest(undefined)
                    }}
                    placeholder={scheme === 'https' ? '443' : '1080'}
                    aria-label={t('Port')}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <TextInput
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value)
                      setTest(undefined)
                    }}
                    placeholder={t('Username (optional)')}
                    autoComplete="off"
                  />
                  <TextInput
                    type="password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      setTest(undefined)
                    }}
                    placeholder={view?.hasPassword ? t('Leave blank to keep') : t('Password')}
                    autoComplete="new-password"
                  />
                </div>
              </>
            )}
          </>
        )}
        <div className="flex flex-wrap items-center gap-2 text-[12px] tabular-nums">
          {getBridge()?.muse?.testProxy && (
            <Button size="sm" variant="secondary" disabled={testing || saving} onClick={() => void runTest()}>
              {testing ? desktopCopy('测试中…', 'Testing…') : desktopCopy('测试连通', 'Test delay')}
            </Button>
          )}
          {test && (
            <span className="flex min-w-0 items-center gap-1.5 break-words text-ink-secondary">
              <span className={cn('size-2 shrink-0 rounded-full', test.ok ? 'bg-status-online' : 'bg-status-error')} />
              {test.ok
                ? desktopCopy('{0} ms · 出口 {1}', '{0} ms · exit {1}', [test.ms ?? '?', test.ip ?? desktopCopy('未知', 'unknown')])
                : desktopNotice(test.error || desktopCopy('失败', 'Failed'))}
            </span>
          )}
        </div>
        <Button size="sm" variant="primary" disabled={saving || testing || !dirty} onClick={() => void save()} className="self-start">
          {t('Save proxy')}
        </Button>
      </div>
    </Section>
  )
}
