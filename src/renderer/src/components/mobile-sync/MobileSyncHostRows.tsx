import { desktopCopy } from '@/lib/desktopCopy'
import type { MobileHostKind, MobileSyncStateView } from '@shared/mobileSync'

const KIND_ORDER: MobileHostKind[] = ['wifi', 'tailscale', 'other']

function kindLabel(kind: MobileHostKind): string {
  if (kind === 'wifi') return desktopCopy('Wi-Fi 地址', 'Wi-Fi address')
  if (kind === 'tailscale') return desktopCopy('Tailscale 地址', 'Tailscale address')
  return desktopCopy('其他地址', 'Other address')
}

/** Desktop addresses grouped by how the phone reaches them, plus a Tailscale hint when none is up. */
export function MobileSyncHostRows({
  state,
  scopeLabel
}: {
  state: MobileSyncStateView
  /** Optional caption naming the bind scope (e.g. "Tailscale / localhost address" in tailscale-localhost mode). */
  scopeLabel?: string
}) {
  const port = state.port
  const groups = KIND_ORDER.map((kind) => ({
    kind,
    hosts: state.hostEntries.filter((e) => e.kind === kind).map((e) => e.host)
  })).filter((g) => g.hosts.length > 0)
  const hasTailscale = groups.some((g) => g.kind === 'tailscale')

  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-main px-3 py-2 ring-1 ring-line/50">
      {scopeLabel && <p className="text-[11px] font-medium text-ink-secondary">{scopeLabel}</p>}
      {groups.map((g) => (
        <div key={g.kind} className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] text-ink-muted">{kindLabel(g.kind)}</span>
          {g.hosts.map((ip) => (
            <span
              key={ip}
              className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-ink ring-1 ring-line/70"
            >
              {ip}:{port}
            </span>
          ))}
        </div>
      ))}
      {!hasTailscale && (
        <p className="text-[11px] text-ink-muted">
          {desktopCopy(
            '出门也想用：电脑和手机都装 Tailscale 并登录同一账号',
            'Away from home: install Tailscale on both computer and phone and sign in to the same account'
          )}
        </p>
      )}
    </div>
  )
}
