import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Activity, FileUp, Loader2, Trash2 } from 'lucide-react'
import type { MuseProxyPoolItemView, MuseProxyScheme, MuseProxyTestResult, MuseProxyView } from '@shared/ipc'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Select } from '@/components/ui/Select'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { autoAssignProxyPool, useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'
import type { Bot } from '@/types'
import { errorMessage } from './PlatformAccountsSection'
import type { SettingsActivity, SettingsTab } from './SettingsView'
// GOXF v20: subscriptions on a user-installed Mihomo kernel.
import {
  Badge,
  latencyClass,
  MihomoKernelCard,
  ProtoTag,
  ProxySubSources,
  SubscriptionImport,
  useMihomoKernel,
  useProxySubs
} from './GoxfProxySubs'
import { ProxyPoolSettings, useDefaultProxy } from './ProxyPoolSettings'
import { poolShortLabel, slotDot } from './ProxyAccountAssign'
import { useAutoRuleSummary } from './ProxyAutoRule'
import { ProxyRemoveConfirm } from './ProxyRemoveConfirm'

const PROXY_PLACEHOLDER = `# 支持每行一个代理（自动识别格式）：
https://user:pass@proxy.example.com:443
http://user:pass@127.0.0.1:7890
socks5://user:pass@127.0.0.1:1080
socks5h://127.0.0.1:1080
192.168.1.10:1080:username:password
127.0.0.1:7890`

export function useProxyPool(
  settingsTab: SettingsTab,
  museAccountCount: number,
  cleaning: RefObject<boolean>,
  { setBusy, setError, setHint }: SettingsActivity
) {
  const [pool, setPool] = useState<MuseProxyPoolItemView[]>([])
  const [accountProxies, setAccountProxies] = useState<Record<string, MuseProxyView>>({})
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    const { settingsOpen, settingsTab, accounts } = useBotStore.getState()
    if (cleaning.current || !settingsOpen || !['overview', 'bot-connections', 'muse-accounts', 'proxy-pool'].includes(settingsTab)) return
    const muse = getBridge()?.muse
    if (!muse) return
    const request = ++requestId.current
    const isCurrent = () => {
      const state = useBotStore.getState()
      return state.settingsOpen && state.settingsTab === settingsTab && requestId.current === request
    }
    try {
      if (muse.listProxyPool) {
        const items = await muse.listProxyPool()
        if (!isCurrent()) return
        setPool(items)
      }
      if (settingsTab === 'muse-accounts' && muse.getProxy) {
        const ids = Object.values(accounts)
          .filter((account) => account.platformId === 'meta-muse')
          .map((account) => account.id)
        const results = await Promise.allSettled(ids.map(async (id) => [id, await muse.getProxy(id)] as const))
        if (!isCurrent()) return
        setAccountProxies(Object.fromEntries(
          results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
        ))
      }
    } catch (err) {
      if (isCurrent()) setError(errorMessage(err))
    }
  }, [cleaning, setError])

  const invalidate = useCallback(() => {
    requestId.current++
  }, [])
  useLayoutEffect(() => invalidate, [invalidate, settingsTab])
  useEffect(() => {
    void refresh()
  }, [refresh, settingsTab, museAccountCount])

  const clear = () => {
    setPool([])
    setAccountProxies({})
  }

  // GOXF fork (cbd4890): assign by the platforms ticked in the pool settings and the per-proxy limit.
  const assignMuseProxies = async () => {
    setBusy(true)
    setError(undefined)
    setHint(undefined)
    try {
      const res = await autoAssignProxyPool()
      if (res) setPool(res.items)
      setHint(`已为勾选平台的 ${res?.assignedCount ?? 0} 个账号分配代理`)
      await refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return { pool, accountProxies, setPool, refresh, invalidate, clear, assignMuseProxies }
}

interface ProxyPoolSectionProps {
  active: boolean
  credentialRevision: number
  museAccountCount: number
  botsByAccountId: ReadonlyMap<string, Bot[]>
  activity: SettingsActivity
  proxyPool: ReturnType<typeof useProxyPool>
  /** GOXF v20: which import tab opens first (mock screenshots). */
  defaultImportTab?: 'list' | 'sub'
}

export function ProxyPoolSection({
  active, credentialRevision, activity, proxyPool, defaultImportTab = 'sub'
}: ProxyPoolSectionProps) {
  useDesktopLocale()
  const tr = useT()
  const accounts = useBotStore((s) => s.accounts)
  const bots = useBotStore((s) => s.bots)
  const { busy, setBusy, setError, setHint } = activity
  const { pool, setPool, refresh, assignMuseProxies } = proxyPool
  const defaultProxy = useDefaultProxy(pool) // GOXF: 软件默认代理
  const [rawProxyText, setRawProxyText] = useState('')
  const [defaultMode, setDefaultMode] = useState<MuseProxyScheme>('socks5')
  const proxyPerProxyLimit = usePrefsStore((s) => s.proxyPerProxyLimit)
  const [testResults, setTestResults] = useState<Record<string, MuseProxyTestResult>>({})
  const [testingIds, setTestingIds] = useState<Set<string>>(() => new Set())
  const [testingAll, setTestingAll] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  // GOXF v20
  const [importTab, setImportTab] = useState<'list' | 'sub'>(defaultImportTab)
  const kernel = useMihomoKernel()
  const subsState = useProxySubs()
  const [groupNow, setGroupNow] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!active || !pool.some((p) => p.sub?.group)) return
    void getBridge()?.goxfProxySubs?.poolCurrent().then(setGroupNow, () => undefined)
  }, [active, pool])
  const mutating = useRef(false)

  useLayoutEffect(() => {
    setRawProxyText('')
    setTestResults({})
    setTestingIds(new Set())
    setTestingAll(false)
    mutating.current = false
  }, [credentialRevision])

  // GOXF fix: every hook must run before the early return (React #310).
  const [filterPoolId, setFilterPoolId] = useState<string | undefined>()
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | undefined>()
  const ruleSummary = useAutoRuleSummary()
  const settingsRef = useRef<HTMLDivElement>(null)

  if (!active) return null

  const defaultChosen = pool.find((p) => p.id === defaultProxy.poolId)
  const defaultLabel =
    defaultProxy.value.choice === 'direct' ? '直连' : defaultChosen ? poolShortLabel(defaultChosen, pool.indexOf(defaultChosen)) : '系统代理'
  const showAccountsOf = (poolId: string) => {
    setFilterPoolId(poolId)
    settingsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const accountLabel = (accId: string) =>
    bots.find((b) => b.accountIds.includes(accId))?.name || accounts[accId]?.displayName || accId

  // GOXF v20: palette colors converged to status tokens.
  const latencyBadgeClass = latencyClass

  const handleSubsAdded = async (added: number, skipped: number) => {
    const assigned = await autoAssignProxyPool().catch(() => undefined)
    const muse = getBridge()?.muse
    if (assigned) setPool(assigned.items)
    else if (muse?.listProxyPool) setPool(await muse.listProxyPool())
    setHint(
      `已加入 ${added} 个订阅节点到代理池` +
        (skipped ? `（${skipped} 个已在池中）` : '') +
        (assigned ? `，已为勾选平台的 ${assigned.assignedCount} 个账号分配代理` : '')
    )
    await refresh()
  }

  const handleTestPool = async (ids?: string[]) => {
    const muse = getBridge()?.muse
    if (!muse?.testProxyPool || pool.length === 0) return
    const targetIds = ids && ids.length > 0 ? ids : pool.map((item) => item.id)
    const isAll = !ids || ids.length === 0
    if (isAll) setTestingAll(true)
    setTestingIds((prev) => {
      const next = new Set(prev)
      for (const id of targetIds) next.add(id)
      return next
    })
    setError(undefined)
    if (isAll) setHint(undefined)
    try {
      const res = await muse.testProxyPool(isAll ? undefined : targetIds)
      setTestResults((prev) => ({ ...prev, ...res }))
      // GOXF fork: main remembers the result as `lastTest` (timed-out proxies are skipped by auto-assign).
      setPool(await muse.listProxyPool())
      if (isAll) {
        const values = Object.values(res)
        const okValues = values.filter((r) => r.ok)
        const avgMs =
          okValues.length > 0
            ? Math.round(
                okValues.reduce((sum, r) => sum + (r.latencyMs ?? 0), 0) / okValues.length
              )
            : null
        setHint(
          avgMs !== null
            ? desktopCopy("代理检测完成：{0} / {1} 可用（平均延迟 {2} ms）", "Proxy testing complete: {0} / {1} available (average delay {2} ms)", [(okValues.length), (values.length), (avgMs)])
            : desktopCopy("代理检测完成：0 / {0} 可用", "Proxy testing completed: 0 / {0} Available", [(values.length)])
        )
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      if (isAll) setTestingAll(false)
      setTestingIds((prev) => {
        const next = new Set(prev)
        for (const id of targetIds) next.delete(id)
        return next
      })
    }
  }

  const failedIds = pool.filter((item) => testResults[item.id]?.ok === false).map((item) => item.id)

  const handleRemoveFailed = async () => {
    const muse = getBridge()?.muse
    if (!muse?.removeProxyPoolItem || failedIds.length === 0) return
    setBusy(true)
    setError(undefined)
    try {
      let next = pool
      for (const id of failedIds) {
        next = await muse.removeProxyPoolItem(id)
      }
      setPool(next)
      setTestResults((prev) => {
        const copy = { ...prev }
        for (const id of failedIds) delete copy[id]
        return copy
      })
      setHint(`已移除 ${failedIds.length} 个失效代理`)
      await refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const handleImportPool = async () => {
    const muse = getBridge()?.muse
    if (!muse?.importProxyPool || !rawProxyText.trim()) return
    setBusy(true)
    setError(undefined)
    setHint(undefined)
    try {
      const res = await muse.importProxyPool(rawProxyText, defaultMode)
      setRawProxyText('')
      setPool(res.items)
      const assigned = await autoAssignProxyPool()
      if (assigned) setPool(assigned.items)
      setHint(
        `已导入 ${res.added} 个代理（池共 ${res.total} 个）` +
          (assigned ? `，已为勾选平台的 ${assigned.assignedCount} 个账号分配代理` : '；勾选平台的新账号会自动分配')
      )
      await refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const handleRemovePoolItem = async (id: string) => {
    const muse = getBridge()?.muse
    if (!muse?.removeProxyPoolItem || busy || testingAll || mutating.current) return
    mutating.current = true
    setBusy(true)
    setError(undefined)
    try {
      const next = await muse.removeProxyPoolItem(id)
      setPool(next)
      setTestResults((prev) => {
        if (!(id in prev)) return prev
        const copy = { ...prev }
        delete copy[id]
        return copy
      })
      await refresh() // GOXF: account bindings changed with the pool
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      mutating.current = false
      setBusy(false)
    }
  }

  const handleClearPool = async () => {
    const muse = getBridge()?.muse
    if (!muse?.clearProxyPool || busy || testingAll || mutating.current) return
    mutating.current = true
    setBusy(true)
    setError(undefined)
    setHint(undefined)
    try {
      const next = await muse.clearProxyPool()
      setPool(next)
      setTestResults({})
      setHint(desktopCopy('已清空代理池，用过池中代理的账号已改回跟随系统', 'Cleared the proxy pool. Accounts that used a pool proxy now follow the system proxy.'))
      await refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      mutating.current = false
      setBusy(false)
    }
  }

  const step = (n: number, title: string, right?: ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
        <span className="grid size-5 place-items-center rounded-full bg-ink text-[11px] text-canvas">{n}</span>
        {title}
      </h3>
      {right}
    </div>
  )

  return (
    <div className="flex flex-col gap-5 animate-veil-in">
      <div>
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">{tr('Proxy pool')}</h2>
        <p className="mt-1 text-[13px] text-ink-secondary">
          ① 先把代理放进池子 → ② 在池里管理和测速 → ③ 决定给谁用。密码用系统钥匙串加密。
        </p>
      </div>

      {/* GOXF: ① 添加到代理池 — 订阅 / 代理 as tabs (订阅 first, opens by default) */}
      {step(1, '添加到代理池', <span className="text-[12px] text-ink-muted">两种来源，都进同一个池子</span>)}
      <div className="-mt-2 rounded-2xl border border-line bg-surface p-4 shadow-soft">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            size="sm"
            value={importTab}
            onValueChange={setImportTab}
            options={[
              { value: 'sub', label: '订阅' },
              { value: 'list', label: '代理' }
            ]}
          />
          {importTab === 'sub' ? (
            <span className="truncate text-[12px] text-ink-muted">需要 Mihomo 内核 · 支持 Clash / Mihomo 订阅，也可粘贴 ss:// vmess:// trojan:// 节点</span>
          ) : (
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-ink-muted">不需要内核</span>
            <div className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
              <span>{desktopCopy("无协议前缀时默认：", "Default when no protocol prefix:")}</span>
              <Select
                size="xs"
                variant="pill"
                value={defaultMode}
                onValueChange={(next) => setDefaultMode(next)}
                className="w-40"
                options={[
                  { value: 'socks5', label: 'SOCKS5' },
                  { value: 'socks5h', label: desktopCopy("SOCKS5H (远程 DNS)", "SOCKS5H (remote DNS)") },
                  { value: 'http', label: 'HTTP' },
                  { value: 'https', label: 'HTTPS (TLS)' }
                ]}
              />
            </div>
            <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp className="size-3.5" /> {desktopCopy("从 .txt 导入", "Import from .txt")}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,text/plain"
              hidden
              onChange={(ev) => {
                const file = ev.target.files?.[0]
                ev.target.value = ''
                if (file) {
                  void file.text().then((txt) =>
                    setRawProxyText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${txt}` : txt))
                  )
                }
              }}
            />
          </div>
          )}
        </div>
        {importTab === 'sub' ? (
          <div className="flex flex-col gap-3">
            {/* GOXF v20: Mihomo kernel for subscription nodes */}
            <MihomoKernelCard kernel={kernel} embedded />
            <SubscriptionImport
              kernel={kernel}
              subsState={subsState}
              busy={busy}
              setBusy={setBusy}
              onError={setError}
              onHint={setHint}
            />
            <ProxySubSources subsState={subsState} busy={busy} onAdded={handleSubsAdded} onError={setError} embedded />
          </div>
        ) : (
        <>
        <textarea
          value={rawProxyText}
          onChange={(e) => setRawProxyText(e.target.value)}
          placeholder={desktopCopy(PROXY_PLACEHOLDER, PROXY_PLACEHOLDER.replace('# 支持每行一个代理（自动识别格式）：', '# One proxy per line (format detected automatically):'))}
          rows={5}
          spellCheck={false}
          className="block w-full resize-none rounded-xl border border-line bg-canvas p-3 font-mono text-[12px] leading-5 text-ink outline-none placeholder:text-ink-muted focus:border-accent-600"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[12px] text-ink-muted">
            {ruleSummary ? `导入后${ruleSummary}（第 ③ 步「自动分配规则」可改）` : '导入后不自动分配，在第 ③ 步给账号选代理'}
          </span>
          <Button variant="primary" size="sm" disabled={busy || !rawProxyText.trim()} onClick={() => void handleImportPool()}>
            {ruleSummary ? '导入并分配' : '导入'}
          </Button>
        </div>
        </>
        )}
      </div>

      {/* GOXF: ② 代理池列表 */}
      {step(2, `${desktopCopy("代理池列表 (", "Proxies (")}${pool.length})`, pool.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {getBridge()?.muse?.testProxyPool && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || testingAll}
                  onClick={() => void handleTestPool()}
                >
                  {testingAll ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Activity className="size-3.5" aria-hidden />
                  )}
                  {testingAll ? desktopCopy("测速中…", "Testing latency…") : desktopCopy("全部测速", "Test all proxies")}
                </Button>
              )}
              {failedIds.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || testingAll}
                  onClick={() => void handleRemoveFailed()}
                >{desktopCopy("移除失效 (", "Remove unavailable proxies (")}{failedIds.length})
                </Button>
              )}
              <Button size="sm" variant="ghost" disabled={busy || testingAll} onClick={() => void handleClearPool()}>{desktopCopy("清空代理池", "Clear proxy pool")}</Button>
            </div>
      ))}
      <div className={cn('-mt-2 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft', pool.length === 0 && 'border-dashed shadow-none')}>
        {pool.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-muted">代理池为空，请在上方导入代理或订阅节点</p>
        ) : (
          <ul className="divide-y divide-line">
            {pool.map((item, idx) => {
              const n = item.assignedAccountIds.length
              // Session result from this screen first; else the last result main remembered.
              const probe: MuseProxyTestResult | undefined =
                testResults[item.id] ??
                (item.lastTest
                  ? { ok: item.lastTest.ok, latencyMs: item.lastTest.ms, exitIp: item.lastTest.ip, error: item.lastTest.error, checkedAt: 0 }
                  : undefined)
              const isTestingItem = testingIds.has(item.id)
              const probeTooltip = probe
                ? probe.ok
                  ? [
                      typeof probe.latencyMs === 'number' ? desktopCopy("延迟 {0} ms", "Latency: {0} ms", [(probe.latencyMs)]) : null,
                      probe.country ? desktopCopy("地区 {0}", "Region {0}", [(probe.country)]) : null,
                      probe.exitIp ? desktopCopy("出口 IP {0}", "Exit IP: {0}", [(probe.exitIp)]) : null
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : probe.error || desktopCopy("代理不可用", "Proxy is not available")
                : undefined
              return (
                <Fragment key={item.id}>
                <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-6 font-mono text-[11px] text-ink-muted">#{idx + 1}</span>
                    {item.sub ? (
                      <>
                        <ProtoTag p={item.sub.group ? 'group' : item.sub.protocol} />
                        <span className="truncate text-ink">{item.sub.name}</span>
                        <span className="truncate text-[11px] text-ink-muted">
                          {item.sub.source}
                          {groupNow[item.id] ? ` · 当前 ${groupNow[item.id]}` : ''}
                        </span>
                      </>
                    ) : (
                      <>
                        <ProtoTag p={item.mode} />
                        <span className="truncate font-mono text-[13px] text-ink">
                          {item.username ? `${item.username}${item.hasPassword ? ':***' : ''}@` : ''}
                          {item.host}:{item.port}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {isTestingItem ? (
                      <Badge className="bg-sunken text-ink-muted">
                        <Loader2 className="size-3 animate-spin" aria-hidden />
                        {desktopCopy("检测中…", "Testing…")}
                      </Badge>
                    ) : probe ? (
                      probe.ok ? (
                        <Badge title={probeTooltip} className={latencyBadgeClass(probe.latencyMs)}>
                          {typeof probe.latencyMs === 'number' ? `${probe.latencyMs} ms` : desktopCopy("可用", "Available")}
                          {probe.country ? ` · ${probe.country}` : ''}
                        </Badge>
                      ) : (
                        <Badge title={probeTooltip} className="bg-status-error/10 text-status-error-ink">
                          {desktopCopy("不可用", "Not Available")}
                        </Badge>
                      )
                    ) : null}
                    {defaultProxy.poolId === item.id && (
                      <Badge className="bg-accent-50 text-accent-600">软件默认</Badge>
                    )}
                    {n === 0 ? (
                      <span className="rounded-full bg-sunken px-2.5 py-0.5 text-[11px] text-ink-muted">{desktopCopy("空闲待分配", "Unassigned")}</span>
                    ) : (
                      <button
                        type="button"
                        title={item.assignedAccountIds.slice(0, 12).map(accountLabel).join('、') + (n > 12 ? ` 等 ${n} 个` : '')}
                        onClick={() => showAccountsOf(item.id)}
                        className="press flex items-center gap-1.5 rounded-full bg-status-online/10 px-2.5 py-0.5 text-[11px] font-medium text-status-online-ink hover:bg-status-online/20"
                      >
                        <span className={cn('size-1.5 rounded-full', slotDot(idx))} aria-hidden />
                        {n === 1 ? accountLabel(item.assignedAccountIds[0]!) : `${n} 个账号`}
                        {proxyPerProxyLimit > 0 ? <span className="tabular-nums text-ink-muted">/{proxyPerProxyLimit}</span> : null}
                      </button>
                    )}
                    {getBridge()?.muse?.testProxyPool && (
                      <IconButton
                        size="sm"
                        label={desktopCopy('测试可用性与延迟', 'Test availability and latency')}
                        disabled={busy || isTestingItem || testingAll}
                        onClick={() => void handleTestPool([item.id])}
                      >
                        <Activity className="size-3.5" />
                      </IconButton>
                    )}
                    <IconButton
                      size="sm"
                      label={desktopCopy('移除代理', 'Remove Proxy')}
                      className="hover:text-status-error-ink"
                      disabled={busy || testingAll || isTestingItem}
                      onClick={() => (n > 0 ? setConfirmRemoveId(item.id) : void handleRemovePoolItem(item.id))}
                    >
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                </li>
                {confirmRemoveId === item.id && (
                  <li>
                    <ProxyRemoveConfirm
                      item={item}
                      pool={pool}
                      defaultLabel={defaultLabel}
                      onCancel={() => setConfirmRemoveId(undefined)}
                      onError={setError}
                      onRemoved={(next, hint) => {
                        setConfirmRemoveId(undefined)
                        setPool(next)
                        setHint(hint)
                        void refresh()
                      }}
                    />
                  </li>
                )}
                </Fragment>
              )
            })}
          </ul>
        )}
      </div>

      {/* GOXF: ③ 使用设置 — only picks from the pool */}
      {step(3, '使用设置', <span className="text-[12px] text-ink-muted">只能选池里的代理</span>)}
      <div className="-mt-2" ref={settingsRef}>
        <ProxyPoolSettings
          pool={pool}
          busy={busy}
          defaultProxy={defaultProxy}
          onAssign={assignMuseProxies}
          filterPoolId={filterPoolId}
          onFilterPoolId={setFilterPoolId}
          onPoolChanged={setPool}
          onError={setError}
          onHint={setHint}
        />
      </div>
    </div>
  )
}
