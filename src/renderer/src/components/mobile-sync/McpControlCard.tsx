import { useState, type ReactNode } from 'react'
import { Bot, Check, Copy, RefreshCw, Unplug } from 'lucide-react'
import type { MobileSyncStateView } from '@shared/mobileSync'
import type { McpSettingsPatch, McpView } from '@shared/mobileSyncMcp'
import { ArkMcpNodeSvg } from '@/components/ui/ArkGlyphs'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { clock } from '@/services/mobileSyncSessions'
import { McpSendDialog, mcpSendConfirmedBefore, rememberMcpSendConfirmed } from './McpSendDialog'

/** GOXF #96 (mock p96-d1/d2): 「手机同步」页的「MCP 控制」卡。The desktop may change everything here. */

const KIND_LABEL: Record<string, [string, string]> = {
  wifi: ['Wi-Fi 直连', 'Wi-Fi'],
  tailscale: ['Tailscale', 'Tailscale'],
  relay: ['出门 · 中转', 'Relay'],
  other: ['直连', 'Direct']
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4 border-t border-line py-3 first:border-t-0 first:pt-0">
      <div className="w-[132px] shrink-0">
        <p className="text-[14px] font-medium text-ink">{label}</p>
        {hint && <p className="mt-0.5 text-[12px] text-ink-muted">{hint}</p>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  )
}

function useCopied(): [string | null, (key: string, run: () => Promise<unknown>) => void] {
  const [copied, setCopied] = useState<string | null>(null)
  return [copied, (key, run) => void run().then(() => {
    setCopied(key)
    window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500)
  }).catch(() => undefined)]
}

function ago(at: number): string {
  const min = Math.round((Date.now() - at) / 60_000)
  if (min < 1) return desktopCopy('刚刚', 'just now')
  if (min < 60) return desktopCopy(`${min} 分钟前`, `${min} min ago`)
  return desktopCopy(`${Math.round(min / 60)} 小时前`, `${Math.round(min / 60)} h ago`)
}

export function McpControlCard({ state, onState }: { state: MobileSyncStateView | null; onState: (s: MobileSyncStateView) => void }) {
  useDesktopLocale()
  const sync = getBridge()?.mobileSync
  const mcp: McpView | undefined = state?.mcp
  const [copied, copy] = useCopied()
  const [askSend, setAskSend] = useState(false)
  const [error, setError] = useState<string>()
  if (!mcp || !sync?.mcpUpdate) return null
  const { settings } = mcp
  const on = settings.enabled
  const live = on && Boolean(state?.running)

  const update = (patch: McpSettingsPatch) => {
    setError(undefined)
    void sync.mcpUpdate!(patch).then(onState).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }
  const pickAccess = (value: string) => {
    if (value === 'read') return update({ access: 'read' })
    if (mcpSendConfirmedBefore()) return update({ access: 'send', askEach: true })
    setAskSend(true)
  }
  const status = !on
    ? desktopCopy('已关闭 · 外部 AI 连不上', 'Off · external AIs cannot connect')
    : !state?.running
      ? desktopCopy('手机同步没开 · 外部 AI 暂时连不上', 'Mobile sync is off · external AIs cannot connect')
      : desktopCopy(
        `运行中 · ${mcp.clients.length} 个 AI 在用 · ${settings.access === 'send' ? '可发消息' : '只读'}`,
        `Running · ${mcp.clients.length} AI connected · ${settings.access === 'send' ? 'can send' : 'read-only'}`
      )

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-soft" data-mcp-card>
      <div className="flex items-center gap-3">
        <div className="grid size-9 place-items-center rounded-xl bg-accent-50 text-accent-700 dark:text-accent-400"><ArkMcpNodeSvg className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium text-ink">{desktopCopy('MCP 控制：让外部 AI 遥控 BotArk', 'MCP control: let external AIs drive BotArk')}</p>
          <p className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
            {live && <span className="size-1.5 rounded-full bg-status-online" />}{status}
          </p>
        </div>
        <SwitchPill checked={on} onCheckedChange={(v) => update({ enabled: v })} aria-label={desktopCopy('允许外部 AI 连接', 'Allow external AIs')} />
      </div>

      <div className="flex flex-col">
        <Row label={desktopCopy('地址', 'Address')} hint={desktopCopy('填进 Claude、Hark 等 App', 'Paste into Claude, Hark…')}>
          {mcp.addresses.length === 0 && <p className="text-[12px] text-ink-muted">{desktopCopy('打开手机同步后出现地址', 'Start mobile sync to get addresses')}</p>}
          {mcp.addresses.map((a) => (
            <div key={a.url} className="flex items-center gap-2">
              <span className="w-[86px] shrink-0 text-[12px] text-ink-secondary">{desktopCopy(...(KIND_LABEL[a.kind] ?? KIND_LABEL['other']!))}</span>
              <code className={cn('min-w-0 flex-1 truncate rounded-lg bg-main px-2.5 py-1.5 font-mono text-[12px]', live ? 'text-ink' : 'text-ink-disabled')}>{a.url}</code>
              <Button size="sm" variant="secondary" disabled={!live} onClick={() => copy(a.url, () => navigator.clipboard.writeText(a.url))}>
                {copied === a.url ? <Check /> : <Copy />}{desktopCopy('复制', 'Copy')}
              </Button>
            </div>
          ))}
          {!mcp.relayOk && <p className="text-[12px] text-status-attention-ink">{desktopCopy('中转没连上：出门地址暂时不能用', 'Relay is down: the away address will not work')}</p>}
        </Row>
        {on && <>
        <Row label={desktopCopy('口令', 'Token')} hint={desktopCopy('与手机配对口令分开', 'Separate from phone pairing')}>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg bg-main px-2.5 py-1.5 font-mono text-[12px] text-ink">••••••••••••  {mcp.tokenTail}</code>
            <Button size="sm" variant="secondary" onClick={() => copy('token', () => sync.mcpCopyToken!())}>
              {copied === 'token' ? <Check /> : <Copy />}{desktopCopy('复制', 'Copy')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void sync.mcpRotate!().then(onState)}><RefreshCw />{desktopCopy('换新', 'New')}</Button>
          </div>
          {mcp.staleToken && (
            <p className="text-[12px] text-status-error-ink">
              {desktopCopy(`有 AI 用旧口令连了 ${mcp.staleToken.count} 次被拒，最近一次 ${clock(mcp.staleToken.lastAt)}`, `Old token refused ${mcp.staleToken.count}×, last at ${clock(mcp.staleToken.lastAt)}`)}
            </p>
          )}
          {!mcp.tokenPersisted && <p className="text-[12px] text-ink-muted">{desktopCopy('系统钥匙串不可用：口令只保留到下次重启', 'Keychain unavailable: the token lasts until restart')}</p>}
        </Row>
        <Row label={desktopCopy('权限', 'Access')} hint={desktopCopy('默认只读', 'Read-only by default')}>
          <SegmentedControl
            className="self-start"
            value={settings.access}
            onValueChange={pickAccess}
            options={[{ value: 'read', label: desktopCopy('只读', 'Read') }, { value: 'send', label: desktopCopy('可发消息', 'Can send') }]}
          />
          <p className="text-[12px] text-ink-muted">{desktopCopy('只读：看 Bot、看会话、读消息。可发消息：另外能发消息、再发一次、撤回。', 'Read: bots, sessions, messages. Can send: also send, resend and recall.')}</p>
          {settings.access === 'send' && (
            <label className="flex items-center gap-2 text-[13px] text-ink">
              <SwitchPill size="sm" checked={settings.askEach} onCheckedChange={(v) => update({ askEach: v })} aria-label={desktopCopy('每条先问我', 'Ask me each time')} />
              {desktopCopy('每条先问我（手机或电脑上点允许）', 'Ask me each time (allow on phone or desktop)')}
            </label>
          )}
        </Row>
        {mcp.clients.length > 0 && (
          <Row label={desktopCopy('正在用的 AI', 'Connected AIs')}>
            {mcp.clients.map((c, i) => (
              <div key={c.id} className="flex items-center gap-2">
                <Bot className={cn('size-4', i === 0 ? 'text-accent-700 dark:text-accent-400' : 'text-ink-muted')} />
                <span className="text-[13px] font-medium text-ink">{c.name}</span>
                <span className="flex-1 text-[12px] text-ink-muted">{ago(c.lastSeenAt)}</span>
                <Button size="sm" variant="ghost" onClick={() => void sync.mcpDisconnect!(c.id).then(onState)}><Unplug />{desktopCopy('断开', 'Disconnect')}</Button>
              </div>
            ))}
          </Row>
        )}
        {mcp.log.length > 0 && (
          <Row label={desktopCopy('最近操作', 'Recent')} hint={desktopCopy('只留最近 50 条', 'Last 50 only')}>
            {mcp.log.slice(0, 8).map((l) => (
              <p key={`${l.at}-${l.text}`} className="flex items-center gap-2 text-[13px] text-ink">
                <span className="w-10 font-mono text-[11px] text-ink-muted">{clock(l.at)}</span>
                <span className="min-w-0 flex-1 truncate">{l.client} {l.text}</span>
                {l.tag && (
                  <span className={cn('rounded-full px-1.5 py-px text-[11px] font-medium', l.tone === 'err' ? 'bg-status-error/10 text-status-error-ink' : 'bg-status-online/10 text-status-online-ink')}>{l.tag}</span>
                )}
              </p>
            ))}
          </Row>
        )}
        </>}
      </div>
      {error && <p className="text-[12px] text-status-error-ink">{error}</p>}
      <McpSendDialog
        open={askSend}
        onCancel={() => setAskSend(false)}
        onConfirm={(askEach) => {
          setAskSend(false)
          rememberMcpSendConfirmed()
          update({ access: 'send', askEach })
        }}
      />
    </div>
  )
}
