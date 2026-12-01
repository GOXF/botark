/**
 * GOXF fork: data for 分配给账号 — one row per account with what it routes through
 * now, and a change() that sets one or many accounts in a single pass.
 *
 * Pool bindings come from the pool list (assignedAccountIds). Accounts on no pool
 * entry are read once with getProxy so 直连 and a hand-typed proxy show truthfully.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MuseProxyPoolItemView, MuseProxyView } from '@shared/ipc'
import { getBridge } from '@/lib/bridge'
import { useBotStore } from '@/store/botStore'
import type { AssignAccountRow, AssignTarget } from './ProxyAccountAssign'
import { errorText } from './GoxfProxySubs'

export function routeOf(view: MuseProxyView | undefined): AssignAccountRow['current'] {
  if (!view || view.mode === 'system') return 'default'
  if (view.mode === 'direct') return 'direct'
  return 'manual'
}

export function useAccountAssign(
  pool: MuseProxyPoolItemView[],
  onPoolChanged: (pool: MuseProxyPoolItemView[]) => void,
  onError: (msg?: string) => void,
  onHint: (msg?: string) => void
) {
  const accounts = useBotStore((s) => s.accounts)
  const bots = useBotStore((s) => s.bots)
  const [routes, setRoutes] = useState<Record<string, MuseProxyView>>({})
  const [changing, setChanging] = useState(false)

  const bound = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of pool) for (const id of p.assignedAccountIds) m.set(id, p.id)
    return m
  }, [pool])

  const unboundKey = Object.keys(accounts).filter((id) => !bound.has(id)).sort().join(',')
  useEffect(() => {
    const muse = getBridge()?.muse
    if (!muse?.getProxy || !unboundKey) return
    let live = true
    const ids = unboundKey.split(',')
    void Promise.allSettled(ids.map(async (id) => [id, await muse.getProxy(id)] as const)).then((res) => {
      if (!live) return
      setRoutes(Object.fromEntries(res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))))
    })
    return () => {
      live = false
    }
  }, [unboundKey])

  const rows = useMemo<AssignAccountRow[]>(() => {
    const list = Object.values(accounts).map((a) => {
      const names = bots
        .filter((b) => b.accountIds?.includes(a.id))
        .map((b) => b.name)
        .filter(Boolean)
      return {
        id: a.id,
        platformId: a.platformId,
        title: names.length ? names.join('、') : a.displayName || a.id,
        account: a.displayName || '',
        current: bound.get(a.id) ?? routeOf(routes[a.id])
      }
    })
    // Same title twice on one platform (e.g. two 「Muse」): show the account name, else a short id.
    const seen = new Map<string, number>()
    for (const r of list) seen.set(`${r.platformId}\u0000${r.title}`, (seen.get(`${r.platformId}\u0000${r.title}`) ?? 0) + 1)
    return list
      .map(({ account, ...r }) => ({
        ...r,
        detail:
          (seen.get(`${r.platformId}\u0000${r.title}`) ?? 0) > 1
            ? account && account !== r.title
              ? account
              : `…${r.id.slice(-6)}`
            : undefined
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'zh'))
  }, [accounts, bots, bound, routes])

  const change = useCallback(
    async (accountIds: string[], target: AssignTarget) => {
      const muse = getBridge()?.muse
      if (!muse?.setProxy || accountIds.length === 0) return accountIds
      const item = pool.find((p) => p.id === target)
      const config = item
        ? { mode: item.mode, poolId: item.id }
        : { mode: target === 'direct' ? ('direct' as const) : ('system' as const) }
      setChanging(true)
      onError(undefined)
      const failedIds: string[] = []
      // One at a time: each change reconnects that account's live streams.
      for (const id of accountIds) {
        try {
          const view = await muse.setProxy(id, config)
          setRoutes((prev) => ({ ...prev, [id]: view }))
        } catch (err) {
          failedIds.push(id)
          if (failedIds.length === 1) onError(errorText(err))
        }
      }
      try {
        if (muse.listProxyPool) onPoolChanged(await muse.listProxyPool())
      } finally {
        setChanging(false)
      }
      const ok = accountIds.length - failedIds.length
      if (ok > 1) onHint(`已改 ${ok} 个账号${failedIds.length ? `，${failedIds.length} 个失败` : ''}`)
      return failedIds
    },
    [pool, onPoolChanged, onError, onHint]
  )

  return { rows, changing, change }
}
