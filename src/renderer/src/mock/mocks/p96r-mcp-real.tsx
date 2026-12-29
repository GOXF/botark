import { useState } from 'react'
import type { MobileSyncStateView } from '@shared/mobileSync'
import type { McpView } from '@shared/mobileSyncMcp'
import { McpControlCard } from '@/components/mobile-sync/McpControlCard'
import { McpSendDialog } from '@/components/mobile-sync/McpSendDialog'
import { McpConfirmCards, McpViaNote } from '@/components/chat/McpChatNotes'
import { SwitchPill } from '@/components/ui/Controls'
import { useMcpVia } from '@/services/mcpVia'
import { usePhoneSync } from '@/services/mobileSyncSessions'

/**
 * p96r（PR #96）电脑端真组件截图：McpControlCard / McpSendDialog / McpViaNote / McpConfirmCards，
 * 假数据 + 假 bridge（只在 mock 页面里装，App 不引用本文件夹）。对照 p96-d1/d2/d3 效果图。
 */

const T = new Date(2026, 11, 7, 12, 21).getTime()
const min = (n: number) => T - n * 60_000

function fakeBridge(): void {
  const w = window as unknown as { electron?: Record<string, unknown> }
  const same = () => new Promise<never>(() => {})
  w.electron = { ...(w.electron ?? {}), mobileSync: { mcpUpdate: same, mcpRotate: same, mcpCopyToken: same, mcpDisconnect: same, mcpDecide: same } }
}

const view = (over: Partial<McpView> = {}): McpView => ({
  settings: { enabled: true, access: 'send', askEach: true },
  tokenTail: 'k7Q2',
  tokenPersisted: true,
  addresses: [
    { kind: 'wifi', url: 'http://192.168.1.8:19472/mcp' },
    { kind: 'tailscale', url: 'http://100.88.12.7:19472/mcp' },
    { kind: 'relay', url: 'https://botark-m.haisiku.com/mcp' }
  ],
  relayOk: true,
  clients: [{ id: 'c1', name: 'Claude', lastSeenAt: Date.now() }, { id: 'c2', name: 'Hark', lastSeenAt: Date.now() - 3 * 3_600_000 }],
  log: [
    { at: min(0), client: 'Claude', text: '发消息给 Gemini 研究员', tag: '手机上允许', tone: 'ok' },
    { at: min(1), client: 'Claude', text: '读了「Gemini 研究员」最近 20 条' },
    { at: min(3), client: 'Claude', text: '列出了 Bot（6 个）' },
    { at: min(16), client: 'Hark', text: '撤回一条给 Gemini 研究员', tag: '已拒绝', tone: 'err' }
  ],
  pending: [],
  ...over
})

const state = (mcp: McpView): MobileSyncStateView => ({
  running: true, port: 19472, hosts: [], hostEntries: [], primaryHost: null, hostName: 'GOXF-PC', fingerprint: '', pairUri: null,
  pairExpiresAtMs: null, includeDirectCredentials: false, bindMode: 'all', tailscaleDetected: false,
  recommendTailscaleBind: false, devices: [], mcp
})

function Frame({ children, width = 760, minHeight }: { children: React.ReactNode; width?: number; minHeight?: number }) {
  return <div className="flex flex-col gap-3 rounded-2xl border border-line bg-main p-5" style={{ width, minHeight }}>{children}</div>
}

export function P96RSettingsMock() {
  fakeBridge()
  const [s] = useState(() => state(view()))
  return <Frame><McpControlCard state={s} onState={() => {}} /></Frame>
}

export function P96ROffMock() {
  fakeBridge()
  const [s] = useState(() => state(view({ settings: { enabled: false, access: 'read', askEach: true }, clients: [], log: [] })))
  return (
    <Frame width={1100} minHeight={720}>
      <McpControlCard state={s} onState={() => {}} />
      <McpSendDialog open onCancel={() => {}} onConfirm={() => {}} />
    </Frame>
  )
}

export function P96RChatMock() {
  fakeBridge()
  useState(() => {
    useMcpVia.setState({ records: [{ id: 'u1', botId: 'b1', text: '第二节再压到 150 字，保留数据表。', via: { client: 'Claude', approvedBy: 'phone', at: T } }] })
    usePhoneSync.setState({
      mcpPending: [{
        id: 'p1', client: 'Claude', kind: 'send', botId: 'b1', botName: 'Gemini 研究员', text: '把结论那段也改成三条要点。',
        createdAt: Date.now(), expiresAt: Date.now() + 112_000
      }]
    })
    return 0
  })
  return (
    <Frame width={760}>
      <div className="flex flex-col items-end">
        <div className="max-w-[420px] rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] text-canvas">第二节再压到 150 字，保留数据表。</div>
        <McpViaNote message={{ id: 'u1', botId: 'b1', role: 'user', text: '第二节再压到 150 字，保留数据表。', createdAt: T }} />
      </div>
      <div className="max-w-[420px] py-0.5 text-[14px] text-ink">已压到 148 字，数据表保留不动。</div>
      <McpConfirmCards />
    </Frame>
  )
}

/** 顺手修：深色模式 SwitchPill 关闭态在卡片（surface）上看得见。 */
export function P96RSwitchMock() {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-5">
      <SwitchPill checked={false} onCheckedChange={() => {}} aria-label="关" />
      <SwitchPill checked onCheckedChange={() => {}} aria-label="开" />
      <SwitchPill size="sm" checked={false} onCheckedChange={() => {}} aria-label="关小" />
      <SwitchPill size="sm" checked onCheckedChange={() => {}} aria-label="开小" />
      <span className="text-[13px] text-ink-secondary">关闭态 / 开启态（卡片面上）</span>
    </div>
  )
}
