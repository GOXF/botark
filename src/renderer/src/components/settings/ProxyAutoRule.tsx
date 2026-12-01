/**
 * GOXF fork: 自动分配规则 — the platform rule (勾平台 + 每个代理最多), folded under
 * 分配给账号, plus the one-line summary ① shows beside its import button so nobody
 * imports without knowing which accounts it will move.
 */
import { ChevronRight, Shuffle } from 'lucide-react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import type { PlatformId } from '@adapters/types'
import { getPlatform } from '@adapters/platforms'
import { Button } from '@/components/ui/Button'
import { NumberStepper } from '@/components/ui/Controls'
import { cn } from '@/lib/cn'
import { usePrefsStore } from '@/store/prefsStore'

/** What 导入 will do, in words: 「会分给 Hark、Meta Muse 的账号，每个代理不限」, or undefined when no platform is ticked. */
export function useAutoRuleSummary(): string | undefined {
  const ticked = usePrefsStore((s) => s.proxyAssignPlatforms)
  const limit = usePrefsStore((s) => s.proxyPerProxyLimit)
  if (ticked.length === 0) return undefined
  const names = ticked.map((p) => getPlatform(p as PlatformId).name).join('、')
  return `会分给 ${names} 的账号，${limit === 0 ? '每个代理不限' : `每个代理最多 ${limit} 个`}`
}

export function ProxyAutoRule({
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
  const summary = useAutoRuleSummary()
  const usable = pool.filter((p) => !p.lastTest || p.lastTest.ok).length
  const piles = usable <= 1 && limit === 0 && ticked.length > 0

  return (
    <div id="goxf-proxy-auto-rule" className="mt-3 border-t border-line pt-3">
      <button type="button" aria-expanded={open} onClick={onToggle} className="press flex items-center gap-1.5 text-[13px] text-ink-secondary">
        <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
        自动分配规则
        <span className="text-[12px] text-ink-muted">{summary ? `${summary}；新账号也按它分` : '未开启，导入的代理不会自动分给账号'}</span>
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
              <Shuffle className="size-3.5" /> 按规则重新分配现有账号
            </Button>
          </div>
          {piles && (
            <p className="rounded-lg bg-status-attention/10 px-3 py-2 text-[12px] text-status-attention-ink">
              池里只有 1 个可用代理、又不限数量，所选平台的账号会全部挤到这一个代理上。想分开就先多加几个代理，或把上限调小。
            </p>
          )}
          <p className="text-[12px] text-ink-muted">超时的代理不参与自动分配。上面逐个改的不受上限限制。</p>
        </div>
      )}
    </div>
  )
}
