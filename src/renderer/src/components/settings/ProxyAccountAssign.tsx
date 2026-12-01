/**
 * GOXF fork: 分配给账号 — every account in one list, grouped by platform, each with
 * its own proxy picker; tick several for a batch change. The old platform rule
 * (平台 + 每个代理最多 + 按规则分配) stays, folded under 自动分配.
 *
 * Built for real scale (50+ accounts, long names): groups collapse, a search and
 * a proxy filter narrow the list, and the pool list's 「N 个账号」 jumps here filtered.
 */
import { useMemo, useState } from 'react'
import { ChevronRight, Search, Shuffle, X } from 'lucide-react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import type { PlatformId } from '@adapters/types'
import { getPlatform } from '@adapters/platforms'
import { Button } from '@/components/ui/Button'
import { NumberStepper } from '@/components/ui/Controls'
import { Select } from '@/components/ui/Select'
import { cn } from '@/lib/cn'
import { usePrefsStore } from '@/store/prefsStore'

/** Where an account goes: a pool entry by id, or one of the two non-pool routes. */
export type AssignTarget = 'default' | 'direct' | string

export interface AssignAccountRow {
  id: string
  platformId: PlatformId
  /** What the user calls it: the bot name(s) on this account, else the account name. */
  title: string
  /** Shown only when titles repeat inside a platform, so twins can be told apart. */
  detail?: string
  /** Current route; 'manual' = its own proxy typed in the account sidebar. */
  current: AssignTarget | 'manual'
}

/** One quiet hue per pool slot, so rows on the same proxy read as a set at a glance. */
const SLOT_DOTS = ['bg-accent-500', 'bg-status-online', 'bg-status-attention', 'bg-status-busy', 'bg-status-error', 'bg-ink-secondary']
export const slotDot = (index: number) => SLOT_DOTS[index % SLOT_DOTS.length]!

export function poolShortLabel(item: MuseProxyPoolItemView, index: number): string {
  return `#${index + 1} ${item.sub ? item.sub.name : `${item.host}:${item.port}`}`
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
  initialOpen = [],
  initialPicked = []
}: {
  pool: MuseProxyPoolItemView[]
  rows: AssignAccountRow[]
  /** What 跟随默认 currently means (跟随系统 / 直连 / #1 …). */
  defaultLabel: string
  busy: boolean
  filterPoolId: string | undefined
  onFilterPoolId: (id: string | undefined) => void
  onChange: (accountIds: string[], target: AssignTarget) => Promise<void>
  onAutoAssign: () => Promise<void>
  /** Mock screenshots only: groups open and rows ticked on first render. */
  initialOpen?: string[]
  initialPicked?: string[]
}) {
  const [query, setQuery] = useState('')
  const [platform, setPlatform] = useState<PlatformId | 'all'>('all')
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initialPicked))
  const [batchTarget, setBatchTarget] = useState<AssignTarget>('default')
  const [open, setOpen] = useState<Set<string>>(() => new Set(initialOpen))
  const [autoOpen, setAutoOpen] = useState(false)

  const targetOptions = useMemo(
    () => [
      { value: 'default', label: `跟随默认（${defaultLabel}）` },
      { value: 'direct', label: '直连' },
      ...pool.map((p, i) => ({ value: p.id, label: poolShortLabel(p, i) }))
    ],
    [pool, defaultLabel]
  )
  const slotIndex = useMemo(() => new Map(pool.map((p, i) => [p.id, i])), [pool])

  const platforms = useMemo(() => {
    const counts = new Map<PlatformId, number>()
    for (const r of rows) counts.set(r.platformId, (counts.get(r.platformId) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])

  const q = query.trim().toLowerCase()
  const visible = rows.filter(
    (r) =>
      (platform === 'all' || r.platformId === platform) &&
      (!filterPoolId || r.current === filterPoolId) &&
      (!q || r.title.toLowerCase().includes(q) || (r.detail ?? '').toLowerCase().includes(q))
  )
  const groups = platforms
    .map(([pid]) => ({ pid, rows: visible.filter((r) => r.platformId === pid) }))
    .filter((g) => g.rows.length > 0)
  // Narrowed views open every group; the full list starts folded so 50 accounts fit on one screen.
  const narrowed = Boolean(q || filterPoolId || platform !== 'all')
  const isOpen = (pid: string) => narrowed || groups.length === 1 || open.has(pid)

  const onPool = rows.filter((r) => r.current !== 'default' && r.current !== 'direct' && r.current !== 'manual').length
  const filterItem = filterPoolId ? pool.find((p) => p.id === filterPoolId) : undefined

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      for (const id of ids) on ? next.add(id) : next.delete(id)
      return next
    })

  const apply = async (ids: string[], target: AssignTarget) => {
    await onChange(ids, target)
    setPicked(new Set())
  }

  const currentLabel = (r: AssignAccountRow) => (r.current === 'manual' ? '自定义（账号侧栏）' : undefined)

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-soft">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[14px] font-medium text-ink">分配给账号</span>
        <span className="text-[12px] text-ink-muted">
          共 {rows.length} 个账号，{onPool} 个用池中代理，其余跟随默认或直连
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-52 grow items-center gap-1.5 rounded-full border border-line px-3 text-[13px] focus-within:border-accent-300">
          <Search className="size-3.5 text-ink-muted" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索账号或机器人名"
            className="w-full bg-transparent outline-none placeholder:text-ink-muted"
          />
        </label>
        <Select
          size="xs"
          variant="pill"
          className="w-40"
          value={platform}
          onValueChange={(v) => setPlatform(v as PlatformId | 'all')}
          options={[
            { value: 'all', label: `全部平台（${rows.length}）` },
            ...platforms.map(([pid, n]) => ({ value: pid, label: `${getPlatform(pid).name}（${n}）` }))
          ]}
        />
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

      <div className="mt-3 flex flex-col">
        {groups.length === 0 && <p className="py-6 text-center text-[13px] text-ink-muted">没有符合条件的账号</p>}
        {groups.map(({ pid, rows: list }) => {
          const ids = list.map((r) => r.id)
          const all = ids.every((id) => picked.has(id))
          const some = !all && ids.some((id) => picked.has(id))
          const usingPool = list.filter((r) => slotIndex.has(r.current)).length
          const expanded = isOpen(pid)
          return (
            <section key={pid} className="border-t border-line first:border-t-0">
              <div className="flex items-center gap-2 py-2">
                <input
                  type="checkbox"
                  aria-label={`选中 ${getPlatform(pid).name} 全部账号`}
                  checked={all}
                  ref={(el) => {
                    if (el) el.indeterminate = some
                  }}
                  onChange={(e) => toggle(ids, e.target.checked)}
                  className="size-3.5 accent-accent-500"
                />
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpen((prev) => (prev.has(pid) ? new Set([...prev].filter((x) => x !== pid)) : new Set([...prev, pid])))}
                  className="press flex grow items-center gap-1.5 text-left text-[13px] text-ink"
                >
                  <ChevronRight className={cn('size-3.5 text-ink-muted transition-transform', expanded && 'rotate-90')} />
                  <span className="font-medium">{getPlatform(pid).name}</span>
                  <span className="text-[12px] text-ink-muted">
                    {list.length} 个{usingPool ? `，${usingPool} 个用池中代理` : ''}
                  </span>
                </button>
              </div>
              {expanded && (
                <ul className="mb-2 flex flex-col">
                  {list.map((r) => {
                    const slot = slotIndex.get(r.current)
                    return (
                      <li key={r.id} className="flex min-h-10 items-center gap-2 rounded-lg pl-5 pr-1 hover:bg-hover">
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
                        </span>
                        <span className={cn('size-2 shrink-0 rounded-full', slot === undefined ? 'bg-line' : slotDot(slot))} aria-hidden />
                        <Select
                          size="xs"
                          variant="pill"
                          className="w-56 shrink-0"
                          disabled={busy}
                          aria-label={`${r.title} 的代理`}
                          value={r.current === 'manual' ? '' : r.current}
                          placeholder={currentLabel(r)}
                          onValueChange={(v) => void apply([r.id], v)}
                          options={targetOptions}
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
      </div>

      {picked.size > 0 && (
        <div className="sticky bottom-2 mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-accent-300 bg-accent-50 px-3 py-2">
          <span className="text-[13px] font-medium text-ink">已选 {picked.size} 个</span>
          <button type="button" className="press text-[12px] text-ink-muted" onClick={() => setPicked(new Set())}>
            取消
          </button>
          <span className="grow" />
          <span className="text-[12px] text-ink-secondary">改为</span>
          <Select size="xs" variant="pill" className="w-56" value={batchTarget} onValueChange={setBatchTarget} options={targetOptions} />
          <Button variant="primary" size="sm" disabled={busy} onClick={() => void apply([...picked], batchTarget)}>
            应用
          </Button>
        </div>
      )}

      <AutoAssignRule pool={pool} platforms={platforms.map(([p]) => p)} busy={busy} open={autoOpen} onToggle={() => setAutoOpen((v) => !v)} onAssign={onAutoAssign} />
    </div>
  )
}

/** The old platform rule, folded: still remembered for new accounts, now with a warning when it would pile everyone onto one proxy. */
function AutoAssignRule({
  pool,
  platforms,
  busy,
  open,
  onToggle,
  onAssign
}: {
  pool: MuseProxyPoolItemView[]
  platforms: PlatformId[]
  busy: boolean
  open: boolean
  onToggle: () => void
  onAssign: () => Promise<void>
}) {
  const ticked = usePrefsStore((s) => s.proxyAssignPlatforms)
  const setTicked = usePrefsStore((s) => s.setProxyAssignPlatforms)
  const limit = usePrefsStore((s) => s.proxyPerProxyLimit)
  const setLimit = usePrefsStore((s) => s.setProxyPerProxyLimit)
  const usable = pool.filter((p) => !p.lastTest || p.lastTest.ok).length
  const piles = usable <= 1 && limit === 0 && ticked.length > 0

  return (
    <div className="mt-3 border-t border-line pt-3">
      <button type="button" aria-expanded={open} onClick={onToggle} className="press flex items-center gap-1.5 text-[13px] text-ink-secondary">
        <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        自动分配规则
        <span className="text-[12px] text-ink-muted">
          {ticked.length ? `${ticked.map((p) => getPlatform(p as PlatformId).name).join('、')}，新账号自动分配` : '未开启'}
        </span>
      </button>
      {open && (
        <div className="mt-3 flex flex-col gap-3 pl-5">
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
            <span className="mr-1 text-ink-secondary">平台</span>
            {platforms.map((pid) => {
              const on = ticked.includes(pid)
              return (
                <button
                  key={pid}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setTicked(on ? ticked.filter((x) => x !== pid) : [...ticked, pid])}
                  className={cn(
                    'press h-7 rounded-full border px-3 text-[12px] transition-colors',
                    on ? 'border-accent-300 bg-accent-50 text-accent-600' : 'border-line text-ink-secondary hover:bg-hover hover:text-ink'
                  )}
                >
                  {getPlatform(pid).name}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-secondary">
            <span>每个代理最多</span>
            <NumberStepper value={limit} onChange={setLimit} min={0} max={99} aria-label="每个代理最多账号数" />
            <span className="text-ink-muted">{limit === 0 ? '个账号，0 是不限' : '个账号'}</span>
            <span className="grow" />
            <Button variant="secondary" size="sm" disabled={busy || ticked.length === 0} onClick={() => void onAssign()}>
              <Shuffle className="size-3.5" /> 按规则分配现有账号
            </Button>
          </div>
          {piles && (
            <p className="rounded-lg bg-status-attention/10 px-3 py-2 text-[12px] text-status-attention-ink">
              池里只有 1 个可用代理、又不限数量，所选平台的账号会全部挤到这一个代理上。想分开就先多加几个代理，或把上限调小。
            </p>
          )}
          <p className="text-[12px] text-ink-muted">超时的代理不参与自动分配。上面逐个选的不受上限限制。</p>
        </div>
      )}
    </div>
  )
}
