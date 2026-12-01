/**
 * GOXF fork: 分配给账号 — platforms are tabs; inside a tab the accounts are grouped
 * by the route they use (#1 …, 不单独设, 直连, 自定义), so who shares a proxy reads
 * at a glance. Each row has a light 「换代理」 menu; tick rows or a whole group for a
 * batch change. A changed row stays where it was with 「已切换 · 撤销」 for a few
 * seconds instead of jumping to its new group.
 *
 * Built for real scale (50+ accounts, long and repeated names).
 */
import { useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import type { PlatformId } from '@adapters/types'
import { getPlatform } from '@adapters/platforms'
import { Button } from '@/components/ui/Button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/Menu'
import { Select } from '@/components/ui/Select'
import { cn } from '@/lib/cn'
import { ProxyAutoRule } from './ProxyAutoRule'

/** Where an account goes: a pool entry by id, or one of the two non-pool routes. */
export type AssignTarget = 'default' | 'direct' | string
type Route = AssignTarget | 'manual'

export interface AssignAccountRow {
  id: string
  platformId: PlatformId
  /** What the user calls it: the bot name(s) on this account, else the account name. */
  title: string
  /** Shown only when titles repeat inside a platform, so twins can be told apart. */
  detail?: string
  /** Current route; 'manual' = its own proxy typed in the account sidebar. */
  current: Route
}

/** One quiet hue per pool slot, so a proxy reads the same here and in the pool list. */
const SLOT_DOTS = ['bg-accent-500', 'bg-status-online', 'bg-status-attention', 'bg-status-busy', 'bg-status-error', 'bg-ink-secondary']
export const slotDot = (index: number) => SLOT_DOTS[index % SLOT_DOTS.length]!

export function poolShortLabel(item: MuseProxyPoolItemView, index: number): string {
  return `#${index + 1} ${item.sub ? item.sub.name : `${item.host}:${item.port}`}`
}

/** 跟随默认 in plain words: what an account with nothing of its own uses right now. */
export const defaultRouteLabel = (defaultLabel: string) => `不单独设（现在走${defaultLabel}）`

const UNDO_MS = 8000
interface Changed {
  from: Route
  failed?: boolean
}

export function ProxyAccountAssign({
  pool,
  rows,
  defaultLabel,
  busy,
  filterPoolId,
  onFilterPoolId,
  onChange,
  onAutoAssign,
  initialTab,
  initialPicked = [],
  initialChanged = {}
}: {
  pool: MuseProxyPoolItemView[]
  rows: AssignAccountRow[]
  /** What 不单独设 means now: 系统代理 / 直连 / #1 …. */
  defaultLabel: string
  busy: boolean
  filterPoolId: string | undefined
  onFilterPoolId: (id: string | undefined) => void
  /** Resolves to the ids that failed. */
  onChange: (accountIds: string[], target: AssignTarget) => Promise<string[]>
  onAutoAssign: () => Promise<void>
  /** Mock screenshots only. */
  initialTab?: PlatformId | 'all'
  initialPicked?: string[]
  initialChanged?: Record<string, Changed>
}) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<PlatformId | 'all' | undefined>(initialTab)
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initialPicked))
  const [batchTarget, setBatchTarget] = useState<AssignTarget>('default')
  const [autoOpen, setAutoOpen] = useState(false)
  const [changed, setChanged] = useState<Record<string, Changed>>(initialChanged)

  // Let 「已切换」 notes fade; the rows then settle into their new groups.
  const changedKey = Object.keys(changed).join(',')
  useEffect(() => {
    if (!changedKey) return
    const t = setTimeout(() => setChanged((prev) => Object.fromEntries(Object.entries(prev).filter(([, c]) => c.failed))), UNDO_MS)
    return () => clearTimeout(t)
  }, [changedKey])

  const slotIndex = useMemo(() => new Map(pool.map((p, i) => [p.id, i])), [pool])
  const routeLabel = (r: Route) => {
    if (r === 'default') return defaultRouteLabel(defaultLabel)
    if (r === 'direct') return '直连'
    if (r === 'manual') return '自定义代理（在账号侧栏设的）'
    const i = slotIndex.get(r)
    return i === undefined ? '已移除的代理' : poolShortLabel(pool[i]!, i)
  }
  const targets: AssignTarget[] = [...pool.map((p) => p.id), 'default', 'direct']
  const targetOptions = targets.map((t) => ({ value: t, label: routeLabel(t) }))

  const platforms = useMemo(() => {
    const counts = new Map<PlatformId, number>()
    for (const r of rows) counts.set(r.platformId, (counts.get(r.platformId) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])

  // Default tab: the platform with the most accounts. A search or a proxy filter looks across all platforms.
  const q = query.trim().toLowerCase()
  const acrossAll = Boolean(q || filterPoolId)
  const current: PlatformId | 'all' = acrossAll ? 'all' : (tab ?? platforms[0]?.[0] ?? 'all')
  const visible = rows.filter(
    (r) =>
      (current === 'all' || r.platformId === current) &&
      (!filterPoolId || r.current === filterPoolId || changed[r.id]?.from === filterPoolId) &&
      (!q || r.title.toLowerCase().includes(q) || (r.detail ?? '').toLowerCase().includes(q))
  )
  const groupOf = (r: AssignAccountRow): Route => changed[r.id]?.from ?? r.current
  const order: Route[] = [...pool.map((p) => p.id), 'default', 'direct', 'manual']
  const groups = order
    .map((route) => ({ route, list: visible.filter((r) => groupOf(r) === route) }))
    .concat([{ route: 'gone', list: visible.filter((r) => !order.includes(groupOf(r))) }])
    .filter((g) => g.list.length > 0)

  const onPool = rows.filter((r) => slotIndex.has(r.current)).length
  const filterItem = filterPoolId ? pool.find((p) => p.id === filterPoolId) : undefined

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      for (const id of ids) on ? next.add(id) : next.delete(id)
      return next
    })

  const apply = async (ids: string[], target: AssignTarget) => {
    const from = Object.fromEntries(rows.filter((r) => ids.includes(r.id)).map((r) => [r.id, r.current]))
    const failed = new Set(await onChange(ids, target))
    setChanged((prev) => {
      const next = { ...prev }
      for (const id of ids) next[id] = { from: prev[id]?.from ?? from[id] ?? 'default', failed: failed.has(id) }
      return next
    })
    setPicked(new Set())
  }
  const undo = async (id: string) => {
    const c = changed[id]
    if (!c || c.from === 'manual') return
    await onChange([id], c.from)
    setChanged((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)))
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-soft">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[14px] font-medium text-ink">分配给账号</span>
        <span className="text-[12px] text-ink-muted">共 {rows.length} 个账号，{onPool} 个用池中代理</span>
      </div>

      <label className="mt-3 flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] focus-within:border-accent-300">
        <Search className="size-3.5 text-ink-muted" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索账号或机器人名"
          className="w-full bg-transparent outline-none placeholder:text-ink-muted"
        />
      </label>

      <div role="tablist" aria-label="按平台看账号" className="mt-3 flex flex-wrap gap-1.5">
        {[['all', rows.length] as const, ...platforms].map(([pid, n]) => {
          const on = current === pid
          return (
            <button
              key={pid}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                setTab(pid)
                setQuery('')
                onFilterPoolId(undefined)
              }}
              className={cn(
                'press h-8 rounded-full border px-3.5 text-[13px] transition-colors',
                on ? 'border-accent-500 bg-accent-500 text-white' : 'border-line text-ink-secondary hover:bg-hover hover:text-ink'
              )}
            >
              {pid === 'all' ? '全部' : getPlatform(pid).name}
              <span className={cn('ml-1.5 tabular-nums', on ? 'text-white/80' : 'text-ink-muted')}>{n}</span>
            </button>
          )
        })}
      </div>

      {filterItem && (
        <div className="mt-2 flex items-center gap-2 text-[12px] text-ink-secondary">
          <span className={cn('size-2 rounded-full', slotDot(slotIndex.get(filterItem.id) ?? 0))} />
          只看用 {poolShortLabel(filterItem, slotIndex.get(filterItem.id) ?? 0)} 的账号
          <button type="button" className="press inline-flex items-center gap-0.5 text-accent-600" onClick={() => onFilterPoolId(undefined)}>
            <X className="size-3" /> 看全部
          </button>
        </div>
      )}

      <div className="mt-3 max-h-[460px] overflow-y-auto rounded-xl border border-line [&>section:last-child_li:last-child]:border-b-0">
        {groups.length === 0 && <p className="py-6 text-center text-[13px] text-ink-muted">没有符合条件的账号</p>}
        {groups.map(({ route, list }) => {
          const ids = list.map((r) => r.id)
          const all = ids.every((id) => picked.has(id))
          const some = !all && ids.some((id) => picked.has(id))
          const slot = slotIndex.get(route)
          return (
            <section key={route}>
              <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-surface px-3 py-1.5 text-[12px] text-ink-secondary">
                <input
                  type="checkbox"
                  aria-label={`选中这组 ${ids.length} 个`}
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = some
                  }}
                  onChange={(e) => toggle(ids, e.target.checked)}
                  className="size-3.5 accent-accent-500"
                />
                <span className={cn('size-2 rounded-full', slot === undefined ? 'bg-line-strong' : slotDot(slot))} aria-hidden />
                <span className="truncate font-medium text-ink">{route === 'gone' ? '已移除的代理' : routeLabel(route)}</span>
                <span className="tabular-nums text-ink-muted">{list.length} 个</span>
              </div>
              <ul>
                {list.map((r) => {
                  const c = changed[r.id]
                  return (
                    <li key={r.id} className="flex min-h-10 items-center gap-2 border-b border-line px-3 hover:bg-hover">
                      <input
                        type="checkbox"
                        aria-label={`选中 ${r.title}`}
                        checked={picked.has(r.id)}
                        onChange={(e) => toggle([r.id], e.target.checked)}
                        className="size-3.5 accent-accent-500"
                      />
                      <span className="min-w-0 grow truncate text-[13px] text-ink" title={r.detail ? `${r.title}（${r.detail}）` : r.title}>
                        {r.title}
                        {r.detail && <span className="ml-1.5 text-[12px] text-ink-muted">{r.detail}</span>}
                        {current === 'all' && <span className="ml-1.5 text-[12px] text-ink-muted">{getPlatform(r.platformId).name}</span>}
                      </span>
                      {c && (
                        <span className={cn('shrink-0 text-[12px]', c.failed ? 'text-status-error-ink' : 'text-status-online-ink')}>
                          {c.failed ? '没改成，仍是原来的' : `已切换到 ${routeLabel(r.current)}`}
                          {!c.failed && c.from !== 'manual' && (
                            <button type="button" className="press ml-2 text-accent-600" onClick={() => void undo(r.id)}>
                              撤销
                            </button>
                          )}
                        </span>
                      )}
                      <Menu>
                        <MenuTrigger asChild disabled={busy}>
                          <button
                            type="button"
                            aria-label={`给 ${r.title} 换代理`}
                            className="press inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] text-ink-secondary hover:bg-active hover:text-ink"
                          >
                            换代理 <ChevronDown className="size-3" />
                          </button>
                        </MenuTrigger>
                        <MenuContent align="end">
                          {targets.map((t) => (
                            <MenuItem key={t} onSelect={() => void apply([r.id], t)} disabled={t === r.current}>
                              <span className={cn('size-2 rounded-full', slotIndex.has(t) ? slotDot(slotIndex.get(t)!) : 'bg-line-strong')} />
                              {routeLabel(t)}
                              {t === r.current && <Check className="ml-auto" />}
                            </MenuItem>
                          ))}
                        </MenuContent>
                      </Menu>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>

      {picked.size > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-accent-300 bg-accent-50 px-3 py-2">
          <span className="text-[13px] font-medium text-ink">已选 {picked.size} 个</span>
          <button type="button" className="press text-[12px] text-ink-muted" onClick={() => setPicked(new Set())}>
            取消
          </button>
          <span className="grow" />
          <span className="text-[12px] text-ink-secondary">改为</span>
          <Select size="xs" variant="pill" className="w-60" value={batchTarget} onValueChange={setBatchTarget} options={targetOptions} />
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void apply([...picked], batchTarget)}>
            应用
          </Button>
        </div>
      )}

      <ProxyAutoRule
        pool={pool}
        platforms={platforms.map(([p]) => p)}
        busy={busy}
        open={autoOpen}
        onToggle={() => setAutoOpen((v) => !v)}
        onAssign={onAutoAssign}
      />
    </div>
  )
}
