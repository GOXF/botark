/**
 * GOXF fork: removing a pool proxy that accounts use asks first and says where
 * they go — 不单独设 (the 软件默认代理) or another pool proxy — instead of moving
 * dozens of accounts silently.
 */
import { useState } from 'react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { getBridge } from '@/lib/bridge'
import { defaultRouteLabel, poolShortLabel } from './ProxyAccountAssign'

export function ProxyRemoveConfirm({
  item,
  pool,
  defaultLabel,
  onCancel,
  onRemoved,
  onError
}: {
  item: MuseProxyPoolItemView
  pool: MuseProxyPoolItemView[]
  defaultLabel: string
  onCancel: () => void
  onRemoved: (next: MuseProxyPoolItemView[], hint: string) => void
  onError: (msg?: string) => void
}) {
  const others = pool.filter((p) => p.id !== item.id)
  const [target, setTarget] = useState<string>('default')
  const [working, setWorking] = useState(false)
  const n = item.assignedAccountIds.length

  const confirm = async () => {
    const muse = getBridge()?.muse
    if (!muse?.removeProxyPoolItem) return
    setWorking(true)
    onError(undefined)
    try {
      const ids = [...item.assignedAccountIds]
      let next = await muse.removeProxyPoolItem(item.id)
      const to = next.find((p) => p.id === target)
      if (to && muse.setProxy) {
        for (const id of ids) await muse.setProxy(id, { mode: to.mode, poolId: to.id })
        if (muse.listProxyPool) next = await muse.listProxyPool()
      }
      const label = to ? poolShortLabel(to, next.indexOf(to)) : defaultRouteLabel(defaultLabel)
      onRemoved(next, `已移除，${n} 个账号改为 ${label}`)
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line bg-status-error/5 px-4 py-2.5 text-[13px]">
      <span className="text-ink">{n} 个账号在用这条代理。移除后它们改为</span>
      <Select
        size="xs"
        variant="pill"
        className="w-64"
        value={target}
        onValueChange={setTarget}
        options={[
          { value: 'default', label: defaultRouteLabel(defaultLabel) },
          ...others.map((p) => ({ value: p.id, label: poolShortLabel(p, pool.indexOf(p)) }))
        ]}
      />
      <span className="grow" />
      <Button size="sm" variant="ghost" disabled={working} onClick={onCancel}>
        取消
      </Button>
      <Button size="sm" variant="danger" disabled={working} onClick={() => void confirm()}>
        移除
      </Button>
    </div>
  )
}
