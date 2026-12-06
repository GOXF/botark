import { useState } from 'react'
import { desktopCopy } from '@/lib/desktopCopy'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Field'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import type { MobileRelayStatusView, MobileSyncStateView } from '@shared/mobileSync'

/** One line for the relay tunnel: 已连 / 连接中 / 未填口令 / 失败原因. */
export function relayStatusText(relay: MobileRelayStatusView | undefined, running: boolean): string {
  if (!running || !relay || relay.state === 'off') return desktopCopy('手机同步开启后自动连接中转', 'Connects when mobile sync is on')
  if (relay.state === 'connected') return desktopCopy('中转已连，出门也能用', 'Relay connected')
  if (relay.state === 'no-token') return relay.detail ?? desktopCopy('未填中转口令', 'No relay token')
  if (relay.state === 'preparing') return desktopCopy('正在准备中转程序…', 'Preparing relay…')
  if (relay.state === 'connecting') return desktopCopy('正在连接中转…', 'Connecting to relay…')
  return relay.detail ?? desktopCopy('中转连接失败', 'Relay failed')
}

/** #95 方案 B: relay token input + tunnel status. The token never comes back from the main process. */
export function MobileSyncRelayRow({
  state,
  onState
}: {
  state: MobileSyncStateView | null
  onState: (next: MobileSyncStateView) => void
}) {
  const [token, setToken] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const relay = state?.relay
  const running = Boolean(state?.running)
  const dot =
    relay?.state === 'connected'
      ? 'bg-status-online'
      : relay?.state === 'failed'
        ? 'bg-status-error'
        : relay?.state === 'preparing' || relay?.state === 'connecting'
          ? 'bg-status-attention'
          : 'bg-ink-faint'

  const save = async (value: string) => {
    const sync = getBridge()?.mobileSync
    if (!sync) return
    setSaving(true)
    setError(undefined)
    try {
      onState(await sync.setRelayToken(value))
      setToken('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-main px-3.5 py-2.5 ring-1 ring-line/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] font-medium text-ink">{desktopCopy('服务器中转', 'Server relay')}</p>
        {relay?.url && <span className="font-mono text-[11px] text-ink-muted">{relay.url}</span>}
      </div>
      <p className="flex items-center gap-1.5 text-[11.5px] text-ink-secondary">
        <span className={cn('size-1.5 shrink-0 rounded-full', dot)} />
        {relayStatusText(relay, running)}
      </p>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (token.trim()) void save(token)
        }}
      >
        <TextInput
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={
            relay?.hasToken
              ? desktopCopy('中转口令已保存（填新的可替换）', 'Relay token saved (enter a new one to replace)')
              : desktopCopy('中转口令', 'Relay token')
          }
          aria-label={desktopCopy('中转口令', 'Relay token')}
          autoComplete="off"
          spellCheck={false}
          className="h-8 font-mono text-[12px]"
        />
        <Button type="submit" size="sm" disabled={saving || !token.trim()}>
          {desktopCopy('保存', 'Save')}
        </Button>
        {relay?.hasToken && (
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => void save('')}>
            {desktopCopy('清除', 'Clear')}
          </Button>
        )}
      </form>
      {error && <p className="text-[11.5px] text-status-error">{error}</p>}
    </div>
  )
}
