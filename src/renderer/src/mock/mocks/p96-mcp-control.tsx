import type { ReactNode } from 'react'
import { Bot, Copy, KeyRound, Monitor, RefreshCw, ShieldAlert, Smartphone, Unplug } from 'lucide-react'
import { ArkMcpNodeSvg } from '@/components/ui/ArkGlyphs'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { cn } from '@/lib/cn'

/**
 * p96（PR #96）电脑端：MCP 服务跑在电脑上，所以电脑端要新增设置卡和两处小改动。
 *  d1 「手机同步」页新增「MCP 控制」卡：开关、地址（直连/中转 + /mcp）、口令、权限、正在用的 AI、最近操作。
 *  d2 默认关闭的样子 + 第一次切到「可发消息」时的确认弹窗。
 *  d3 聊天里：外部 AI 发的消息带来源标记；待确认的发送电脑上也能点。
 */

const noop = () => {}

function Frame({ caption, children, width = 760 }: { caption: string; children: ReactNode; width?: number }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <p className="font-mono text-[11px] text-ink-muted">{caption}</p>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function NewTag() {
  return <span className="rounded-full bg-accent-50 px-1.5 py-px text-[11px] font-medium text-accent-700 dark:text-accent-400">新增</span>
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

function CopyLine({ tag, value, dim }: { tag: string; value: string; dim?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-[86px] shrink-0 text-[12px] text-ink-secondary">{tag}</span>
      <code className={cn('min-w-0 flex-1 truncate rounded-lg bg-sunken px-2.5 py-1.5 font-mono text-[12px]', dim ? 'text-ink-disabled' : 'text-ink')}>{value}</code>
      <Button size="sm" variant="secondary" disabled={dim}><Copy />复制</Button>
    </div>
  )
}

function CardHead({ on, status }: { on: boolean; status: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-9 place-items-center rounded-xl bg-accent-50 text-accent-700 dark:text-accent-400"><ArkMcpNodeSvg className="size-5" /></div>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[14px] font-medium text-ink">MCP 控制：让外部 AI 遥控 BotArk <NewTag /></p>
        <p className="text-[12px] text-ink-secondary">{status}</p>
      </div>
      <SwitchPill checked={on} onCheckedChange={noop} aria-label="允许外部 AI 连接" />
    </div>
  )
}

const LOG = [
  { t: '12:21', who: 'Claude', what: '给「Gemini 研究员」发了一条', tag: '手机上允许', tone: 'ok' },
  { t: '12:20', who: 'Claude', what: '读了「周报第 48 周」最近 20 条', tag: '', tone: '' },
  { t: '12:18', who: 'Claude', what: '列出了 Bot（6 个）', tag: '', tone: '' },
  { t: '12:05', who: 'Hark', what: '想撤回一条', tag: '已拒绝', tone: 'err' }
]

export function P96D1SettingsMock() {
  return (
    <Frame caption="#96 电脑端 · 设置 →「手机同步」页，配对卡下面新增「MCP 控制」卡（复用 #95 的地址与中转）">
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-soft">
        <CardHead on status={<span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-status-online" />运行中 · 1 个 AI 在用 · 默认只读</span>} />
        <div className="flex flex-col">
          <Row label="地址" hint="填进 Claude、Hark 等 App">
            <CopyLine tag="Wi-Fi 直连" value="http://192.168.1.8:47321/mcp" />
            <CopyLine tag="Tailscale" value="http://100.88.12.7:47321/mcp" />
            <CopyLine tag="出门 · 中转" value="https://botark-m.haisiku.com/mcp" />
          </Row>
          <Row label="口令" hint="与手机配对口令分开">
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 rounded-lg bg-sunken px-2.5 py-1.5 font-mono text-[12px] text-ink">••••••••••••  k7Q2</code>
              <Button size="sm" variant="secondary"><Copy />复制</Button>
              <Button size="sm" variant="secondary"><RefreshCw />换新</Button>
            </div>
          </Row>
          <Row label="权限" hint="默认只读">
            <SegmentedControl value="send" onValueChange={noop} options={[{ value: 'read', label: '只读' }, { value: 'send', label: '可发消息' }]} />
            <p className="text-[12px] text-ink-muted">只读：看 Bot、看会话、读消息。可发消息：另外能发消息、再发一次、撤回。</p>
            <label className="flex items-center gap-2 text-[13px] text-ink"><SwitchPill size="sm" checked onCheckedChange={noop} aria-label="每条先问我" />每条先问我（手机或电脑上点允许）</label>
          </Row>
          <Row label="正在用的 AI">
            {[{ n: 'Claude', s: '手机 · 刚刚', live: true }, { n: 'Hark', s: '手机 · 3 小时前', live: false }].map((c) => (
              <div key={c.n} className="flex items-center gap-2">
                <Bot className={cn('size-4', c.live ? 'text-accent-700 dark:text-accent-400' : 'text-ink-muted')} />
                <span className="text-[13px] font-medium text-ink">{c.n}</span>
                <span className="flex-1 text-[12px] text-ink-muted">{c.s}</span>
                <Button size="sm" variant="ghost"><Unplug />断开</Button>
              </div>
            ))}
          </Row>
          <Row label="最近操作" hint="只留最近 50 条">
            {LOG.map((l) => (
              <p key={l.t + l.what} className="flex items-center gap-2 text-[13px] text-ink">
                <span className="w-10 font-mono text-[11px] text-ink-muted">{l.t}</span>
                <span className="min-w-0 flex-1 truncate">{l.who} {l.what}</span>
                {l.tag && (
                  <span className={cn('rounded-full px-1.5 py-px text-[11px] font-medium', l.tone === 'ok' ? 'bg-status-online/10 text-status-online-ink' : 'bg-status-error/10 text-status-error-ink')}>{l.tag}</span>
                )}
              </p>
            ))}
          </Row>
        </div>
      </div>
    </Frame>
  )
}

export function P96D2OffMock() {
  return (
    <Frame caption="#96 电脑端 · 默认关闭（地址变灰不可复制）；第一次切到「可发消息」弹确认">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5 shadow-soft">
        <CardHead on={false} status="已关闭 · 外部 AI 连不上" />
        <CopyLine tag="Wi-Fi 直连" value="http://192.168.1.8:47321/mcp" dim />
      </div>
      <div className="mx-auto flex w-[420px] flex-col gap-3 rounded-2xl border border-line-strong bg-main p-5 shadow-dialog">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-5 text-status-attention" />
          <p className="text-[15px] font-semibold text-ink">允许外部 AI 替你发消息？</p>
        </div>
        <p className="text-[13px] leading-5 text-ink-secondary">
          打开后，持有口令的 AI 能给任何 Bot 发消息、再发一次、撤回。登录、切换账号、右侧画布和云浏览器它都碰不到。
        </p>
        <label className="flex items-center gap-2 text-[13px] text-ink"><SwitchPill size="sm" checked onCheckedChange={noop} aria-label="每条先问我" />每条先问我（建议保持打开）</label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary">取消</Button>
          <Button variant="primary">打开</Button>
        </div>
      </div>
    </Frame>
  )
}

export function P96D3ChatMock() {
  return (
    <Frame caption="#96 电脑端 · 聊天里：外部 AI 发的消息下面多一行来源；待确认的发送电脑上也能点" width={620}>
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[420px] rounded-2xl bg-bubble-user px-3.5 py-2 text-[14px] text-ink">第二节再压到 150 字，保留数据表。</div>
        <p className="flex items-center gap-1.5 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-50 px-1.5 py-px font-medium text-accent-700 dark:text-accent-400"><KeyRound className="size-3" />经 Claude（MCP）</span>
          <Smartphone className="size-3" />手机上允许 · 12:21 <NewTag />
        </p>
      </div>
      <div className="max-w-[420px] rounded-2xl bg-bubble px-3.5 py-2 text-[14px] text-ink">已压到 148 字，数据表保留不动。</div>
      <div className="flex w-[440px] flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-soft">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-status-attention" />
          <p className="flex-1 text-[14px] font-medium text-ink">Claude 想替你发一条消息</p>
          <NewTag />
        </div>
        <p className="text-[12px] text-ink-secondary">发给 Gemini 研究员 · 周报第 48 周</p>
        <p className="rounded-lg bg-sunken px-3 py-2 text-[13px] text-ink">把结论那段也改成三条要点。</p>
        <div className="flex items-center gap-2">
          <Monitor className="size-3.5 text-ink-muted" />
          <span className="flex-1 text-[12px] text-ink-muted">手机上同时弹出，先点的算 · 1:52 后自动拒绝</span>
          <Button size="sm" variant="secondary">拒绝</Button>
          <Button size="sm" variant="primary">允许发送</Button>
        </div>
      </div>
    </Frame>
  )
}
