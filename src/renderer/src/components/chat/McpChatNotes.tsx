import { useEffect, useState } from 'react'
import { Bot, KeyRound, Monitor, Smartphone } from 'lucide-react'
import type { ChatMessage } from '@/types'
import { mcpApprovedLabel, mcpViaTag, type McpPendingConfirm } from '@shared/mobileSyncMcp'
import { Button } from '@/components/ui/Button'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { getBridge } from '@/lib/bridge'
import { findVia, useMcpVia } from '@/services/mcpVia'
import { clock, usePhoneSync } from '@/services/mobileSyncSessions'

/** GOXF #96 (mock p96-d3): an external AI's message and its pending sends, in the chat. */

const en = () => desktopCopy('zh', 'en') === 'en'

/** 「经 Claude（MCP）· 你在手机上允许 · 12:21」 under a message an external AI sent. */
export function McpViaNote({ message }: { message: Pick<ChatMessage, 'id' | 'botId' | 'role' | 'text' | 'createdAt'> }) {
  useDesktopLocale()
  const via = useMcpVia((s) => findVia(s.records, message))
  if (!via) return null
  const Icon = via.approvedBy === 'phone' ? Smartphone : Monitor
  return (
    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-muted" data-mcp-via>
      <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-50 px-1.5 py-px font-medium text-accent-700 dark:text-accent-400">
        <KeyRound className="size-3" />{mcpViaTag(via.client, en())}
      </span>
      {via.approvedBy !== 'auto' && <Icon className="size-3" />}
      {mcpApprovedLabel(via.approvedBy, en())} · {clock(via.at)}
    </p>
  )
}

function useSecondsLeft(until: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  return Math.max(0, Math.round((until - now) / 1000))
}

const ACTION: Record<McpPendingConfirm['kind'], [string, string]> = {
  send: ['想替你发一条消息', 'wants to send a message for you'],
  retry: ['想再发一次', 'wants to resend'],
  recall: ['想撤回一条', 'wants to recall a message']
}

function ConfirmCard({ p }: { p: McpPendingConfirm }) {
  const left = useSecondsLeft(p.expiresAt)
  const [busy, setBusy] = useState(false)
  const decide = (allow: boolean, quiet = false) => {
    setBusy(true)
    void getBridge()?.mobileSync?.mcpDecide?.(p.id, allow, quiet).finally(() => setBusy(false))
  }
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-soft" data-mcp-confirm>
      <div className="flex items-center gap-2">
        <Bot className="size-4 text-status-attention" />
        <p className="flex-1 text-[14px] font-medium text-ink">{p.client} {desktopCopy(...ACTION[p.kind])}</p>
      </div>
      <p className="text-[12px] text-ink-secondary">{desktopCopy(`发给 ${p.botName}`, `To ${p.botName}`)}{p.sessionTitle ? ` · ${p.sessionTitle}` : ''}</p>
      <p className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-main px-3 py-2 text-[13px] text-ink">{p.text}</p>
      <div className="flex items-center gap-2">
        <Monitor className="size-3.5 text-ink-muted" />
        <span className="flex-1 text-[12px] text-ink-muted">
          {desktopCopy(`手机上同时弹出，先点的算 · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} 后自动拒绝`, `Also on your phone; first answer counts · auto-deny in ${left}s`)}
        </span>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide(true, true)}>{desktopCopy('允许，30 分钟内不再问', 'Allow, quiet 30 min')}</Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => decide(false)}>{desktopCopy('拒绝', 'Deny')}</Button>
        <Button size="sm" variant="primary" disabled={busy} onClick={() => decide(true)}>{desktopCopy('允许发送', 'Allow')}</Button>
      </div>
    </div>
  )
}

/** Sends waiting for 允许 (any bot: the card says where it goes). */
export function McpConfirmCards() {
  useDesktopLocale()
  const pending = usePhoneSync((s) => s.mcpPending)
  if (!pending.length) return null
  return (
    <div className="mx-auto mb-2 flex w-full max-w-[720px] flex-col gap-2 px-8">
      {pending.map((p) => <ConfirmCard key={p.id} p={p} />)}
    </div>
  )
}
