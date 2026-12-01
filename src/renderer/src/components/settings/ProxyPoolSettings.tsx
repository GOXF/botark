/**
 * GOXF fork: step ③ of the proxy pool page — 使用设置. Everything here picks
 * from the pool, so it is locked while the pool is empty:
 * - 软件默认代理 (new): what accounts on 跟随系统, subscription downloads and the updater use.
 * - 分配给账号: every account with its own proxy picker, batch change, and the platform rule folded under 自动分配 (ProxyAccountAssign).
 */
import { useCallback, useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import type { GoxfDefaultProxy } from '@shared/goxfProxySubs'
import { Select } from '@/components/ui/Select'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import { errorText } from './GoxfProxySubs'
import { ProxyAccountAssign, poolShortLabel } from './ProxyAccountAssign'
import { useAccountAssign } from './useAccountAssign'

export function poolItemLabel(item: MuseProxyPoolItemView): string {
  return item.sub ? item.sub.name : `${item.host}:${item.port}`
}

/** The saved 软件默认代理; re-read when the pool changes (removing its entry resets it to 跟随系统). */
export function useDefaultProxy(pool: MuseProxyPoolItemView[]) {
  const [value, setValue] = useState<GoxfDefaultProxy>({ choice: 'system' })
  const [saving, setSaving] = useState(false)
  const poolKey = pool.map((p) => p.id).join(',')
  useEffect(() => {
    void getBridge()?.goxfProxySubs?.defaultGet?.().then(setValue, () => undefined)
  }, [poolKey])

  const save = useCallback(async (next: GoxfDefaultProxy): Promise<string | undefined> => {
    const api = getBridge()?.goxfProxySubs
    if (!api?.defaultSet) return '这个版本不支持软件默认代理'
    setSaving(true)
    try {
      setValue(await api.defaultSet(next, Object.keys(useBotStore.getState().accounts)))
      return undefined
    } catch (err) {
      setValue(next)
      return errorText(err)
    } finally {
      setSaving(false)
    }
  }, [])

  const poolId = value.choice === 'pool' ? value.poolId : undefined
  return { value, saving, save, poolId }
}

const card = 'rounded-2xl border border-line bg-surface p-4 shadow-soft'

export function ProxyPoolSettings({
  pool,
  busy,
  defaultProxy,
  onAssign,
  filterPoolId,
  onFilterPoolId,
  onPoolChanged,
  onError,
  onHint
}: {
  pool: MuseProxyPoolItemView[]
  busy: boolean
  defaultProxy: ReturnType<typeof useDefaultProxy>
  onAssign: () => Promise<void>
  filterPoolId: string | undefined
  onFilterPoolId: (id: string | undefined) => void
  onPoolChanged: (pool: MuseProxyPoolItemView[]) => void
  onError: (msg?: string) => void
  onHint: (msg?: string) => void
}) {
  const { value, saving, save } = defaultProxy
  const { rows, changing, change } = useAccountAssign(pool, onPoolChanged, onError, onHint)

  if (pool.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[13px] text-ink-muted">
        <Lock className="mx-auto mb-2 size-4" aria-hidden />
        代理池为空，这里暂时不能设置。先在第 ① 步添加代理，「软件默认代理」「分配给账号」才能选。
        <div className="mt-1 text-[12px]">此时没分到代理的账号{value.choice === 'direct' ? '直连' : '跟随系统'}。</div>
      </div>
    )
  }

  const choose = async (next: GoxfDefaultProxy) => {
    onError(undefined)
    const err = await save(next)
    if (err) onError(err)
    else onHint(next.choice === 'pool' ? '软件默认代理已切换，跟随系统的账号已改走它' : next.choice === 'direct' ? '软件默认代理：直连' : '软件默认代理：跟随系统')
  }
  const firstOk = pool.find((p) => p.lastTest?.ok) ?? pool[0]!
  const chosen = value.choice === 'pool' ? pool.find((p) => p.id === value.poolId) : undefined
  const chosenBad = chosen?.lastTest && !chosen.lastTest.ok
  const defaultLabel =
    value.choice === 'direct' ? '直连' : chosen ? poolShortLabel(chosen, pool.indexOf(chosen)) : '跟随系统'

  return (
    <div className="flex flex-col gap-3">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-medium text-ink">软件默认代理</span>
          <span className="grow" />
          <SegmentedControl
            size="sm"
            value={value.choice}
            onValueChange={(c) => void choose(c === 'pool' ? { choice: 'pool', poolId: chosen?.id ?? firstOk.id } : { choice: c })}
            options={[
              { value: 'system', label: '跟随系统' },
              { value: 'direct', label: '直连' },
              { value: 'pool', label: '池中代理' }
            ]}
          />
          {value.choice === 'pool' && (
            <Select
              size="xs"
              variant="pill"
              className={cn('w-64', chosenBad && 'text-status-error-ink')}
              value={value.poolId}
              onValueChange={(id) => void choose({ choice: 'pool', poolId: id })}
              options={pool.map((p, i) => ({ value: p.id, label: `#${i + 1} ${poolItemLabel(p)}` }))}
            />
          )}
        </div>
        <p className="mt-2 text-[12px] text-ink-muted">
          没分到代理的账号（含新账号登录）、订阅下载、软件自更新都走它；账号自己的代理优先。默认「跟随系统」，和以前一样。
          {saving ? ' 切换中…' : ''}
        </p>
        {chosenBad && (
          <p className="mt-1 text-[12px] text-status-error-ink">这条代理上次检测不可用。跟随系统的账号不会自动改成直连，请换一条或重新测速。</p>
        )}
      </div>

      <ProxyAccountAssign
        pool={pool}
        rows={rows}
        defaultLabel={defaultLabel}
        busy={busy || changing}
        filterPoolId={filterPoolId}
        onFilterPoolId={onFilterPoolId}
        onChange={change}
        onAutoAssign={onAssign}
      />
    </div>
  )
}
