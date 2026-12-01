/**
 * GOXF fork: step ③ of the proxy pool page — 使用设置. Everything here picks
 * from the pool, so it is locked while the pool is empty:
 * - 软件默认代理 (new): what accounts on 跟随系统, subscription downloads and the updater use.
 * - 分配给账号: the platforms ticked, the per-proxy limit and the assign button (moved here from the import card).
 */
import { useCallback, useEffect, useState } from 'react'
import { Lock, Shuffle } from 'lucide-react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import type { GoxfDefaultProxy } from '@shared/goxfProxySubs'
import type { PlatformId } from '@adapters/types'
import { getPlatform } from '@adapters/platforms'
import { Button } from '@/components/ui/Button'
import { NumberStepper } from '@/components/ui/Controls'
import { Select } from '@/components/ui/Select'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'
import { errorText } from './GoxfProxySubs'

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
  onError,
  onHint
}: {
  pool: MuseProxyPoolItemView[]
  busy: boolean
  defaultProxy: ReturnType<typeof useDefaultProxy>
  onAssign: () => Promise<void>
  onError: (msg?: string) => void
  onHint: (msg?: string) => void
}) {
  const accounts = useBotStore((s) => s.accounts)
  const proxyAssignPlatforms = usePrefsStore((s) => s.proxyAssignPlatforms)
  const setProxyAssignPlatforms = usePrefsStore((s) => s.setProxyAssignPlatforms)
  const proxyPerProxyLimit = usePrefsStore((s) => s.proxyPerProxyLimit)
  const setProxyPerProxyLimit = usePrefsStore((s) => s.setProxyPerProxyLimit)
  const accountPlatformIds = [...new Set(Object.values(accounts).map((a) => a.platformId))] as PlatformId[]
  const { value, saving, save } = defaultProxy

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

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] font-medium text-ink">分配给账号</span>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => void onAssign()}>
            <Shuffle className="size-3.5" /> 按设置分配给现有账号
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="mr-1 text-ink-secondary">分配给</span>
          {accountPlatformIds.length === 0 && <span className="text-ink-muted">还没有账号</span>}
          {accountPlatformIds.map((pid) => {
            const on = proxyAssignPlatforms.includes(pid)
            return (
              <button
                key={pid}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setProxyAssignPlatforms(on ? proxyAssignPlatforms.filter((x) => x !== pid) : [...proxyAssignPlatforms, pid])
                }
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
        <div className="mt-3 flex items-center gap-2 text-[13px] text-ink-secondary">
          <span>每个代理最多</span>
          <NumberStepper value={proxyPerProxyLimit} onChange={setProxyPerProxyLimit} min={0} max={99} aria-label="每个代理最多账号数" />
          <span className="text-ink-muted">{proxyPerProxyLimit === 0 ? '0 = 不限，平均分摊' : '个账号 · 1 就是一号一代理'}</span>
        </div>
      </div>
      <p className="text-[12px] text-ink-muted">
        超时的代理不参与自动分配；勾选的平台会记住，之后新加的账号自动分配。手动在账号侧栏「网络代理」里选的代理不受上限限制。
      </p>
    </div>
  )
}
