import { ShieldCheck, Smartphone } from 'lucide-react'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { approvalKey, optionKey } from '@shared/mobileSyncSessions'
import { clock, DECISION_LABEL, phoneViewingElsewhere, usePhoneSync } from '@/services/mobileSyncSessions'

/** GOXF #94 (mock p94-d1/d3/d4): what the desktop shows about a paired phone. */

/** 「在手机上选的 · HH:MM」 under an option widget the phone answered. */
export function PhonePickNote({ botId, messageId, widgetId }: { botId: string; messageId: string; widgetId: string }) {
  useDesktopLocale()
  const rec = usePhoneSync((s) => s.interactions[optionKey(botId, messageId, widgetId)])
  if (rec?.by !== 'phone') return null
  return (
    <p className="flex items-center gap-1 text-[12px] text-ink-muted" data-phone-pick>
      <Smartphone className="size-3.5" />{desktopCopy('在手机上选的', 'Picked on phone')} · {clock(rec.at)}
    </p>
  )
}

/** Answered approvals of this account, folded to one line each with where they were answered. */
export function ApprovalResults({ accountId, hideIds }: { accountId: string; hideIds: string[] }) {
  useDesktopLocale()
  const interactions = usePhoneSync((s) => s.interactions)
  const prefix = approvalKey(accountId, '')
  const since = Date.now() - 30 * 60_000
  const rows = Object.entries(interactions)
    .filter(([k, r]) => k.startsWith(prefix) && r.at >= since && !hideIds.includes(k.slice(prefix.length)))
    .slice(-3)
  if (!rows.length) return null
  return (
    <div className="mx-auto mb-2 flex max-w-[720px] flex-col gap-1" data-approval-results>
      {rows.map(([k, r]) => (
        <p key={k} className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[12px] text-ink-secondary">
          <ShieldCheck className="size-3.5 shrink-0 text-status-online-ink" />
          <span className="min-w-0 flex-1 truncate">{DECISION_LABEL[r.answer] ?? r.answer}{r.label ? `：${r.label}` : ''}</span>
          <span className="shrink-0 text-ink-muted">
            {r.by === 'phone' ? desktopCopy('在手机上点的', 'Answered on phone') : desktopCopy('在电脑上点的', 'Answered here')} · {clock(r.at)}
          </span>
        </p>
      ))}
    </div>
  )
}

/** One line over a session list: the phone moved to another session and this computer stays put. */
export function PhoneViewingHint({ botId, activeSessionId }: { botId: string; activeSessionId?: string }) {
  useDesktopLocale()
  const elsewhere = usePhoneSync((s) => phoneViewingElsewhere(s.viewing, botId, activeSessionId))
  if (!elsewhere) return null
  return (
    <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[12px] text-ink-secondary shadow-soft" data-phone-viewing-hint>
      <Smartphone className="size-3.5 shrink-0 text-status-online-ink" />
      <span className="min-w-0 flex-1">{desktopCopy('手机切到了另一个会话，电脑不跟着切', 'Your phone switched to another session; this computer stays here')}</span>
    </div>
  )
}

/** 「手机在看」 tag next to a session title. */
export function PhoneViewingTag({ botId, sessionId }: { botId: string; sessionId: string }) {
  useDesktopLocale()
  const on = usePhoneSync((s) => s.viewing.some((v) => v.botId === botId && v.sessionId === sessionId))
  if (!on) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-status-online/10 px-1.5 py-px text-[11px] font-medium text-status-online-ink">
      <Smartphone className="size-3" />{desktopCopy('手机在看', 'On phone')}
    </span>
  )
}
