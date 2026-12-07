/**
 * GOXF #94 desktop side: answers the phone's session list / history requests, maps option widgets and
 * progress cards for phones, and claims desktop clicks first so the phone and the desktop never both run one.
 */
import { create } from 'zustand'
import type { ChatMessage, ChatOptionWidget } from '@/types'
import type { MobileSyncedMessage, MobileSyncStateView } from '@shared/mobileSync'
import {
  approvalKey,
  optionKey,
  type InteractionRecord,
  type MobileQuery,
  type MobileQueryResult,
  type MobileSessionSummary,
  type MobileSyncedCard,
  type MobileSyncedOption,
  type PhoneViewing
} from '@shared/mobileSyncSessions'
import { harkProjects } from '@shared/harkProjects'
import { getBridge } from '@/lib/bridge'
import type { McpPendingConfirm } from '@shared/mobileSyncMcp'
import { useBotStore } from '@/store/botStore'

/** What the desktop UI shows about phones: sessions they look at, and who answered what first. */
export const usePhoneSync = create<{ viewing: PhoneViewing[]; interactions: Record<string, InteractionRecord>; mcpPending: McpPendingConfirm[] }>(() => ({
  viewing: [],
  interactions: {},
  mcpPending: []
}))

export function notePhoneState(state: MobileSyncStateView): void {
  const connected = state.devices.some((d) => d.connected)
  usePhoneSync.setState({ viewing: connected ? state.phoneViewing ?? [] : [], interactions: state.interactions ?? {}, mcpPending: state.mcp?.pending ?? [] })
}

/** Phone views another session than the desktop's active one (desktop does not follow). */
export function phoneViewingElsewhere(viewing: PhoneViewing[], botId: string, activeSessionId: string | undefined): boolean {
  return viewing.some((v) => v.botId === botId && v.sessionId !== activeSessionId)
}

export function mobileWidgetExtras(m: ChatMessage): Pick<MobileSyncedMessage, 'options' | 'cards'> {
  const options: MobileSyncedOption[] = (m.widgets ?? []).map((w) => ({
    widgetId: w.widgetId,
    options: w.options,
    ...(w.selectedText ? { selectedText: w.selectedText } : {}),
    ...(w.customInputPlaceholder ? { customInputPlaceholder: w.customInputPlaceholder } : {})
  }))
  // Only the title / status of a progress card goes to phones; the live view stays here.
  const cards: MobileSyncedCard[] = (m.richWidgets ?? []).flatMap((w) =>
    w.kind === 'session_card'
      ? [{ widgetId: w.widgetId, kind: 'progress' as const, title: w.title, ...(w.subtitle ? { subtitle: w.subtitle } : {}), ...(w.status ? { status: w.status } : {}) }]
      : []
  )
  return { ...(options.length ? { options } : {}), ...(cards.length ? { cards } : {}) }
}

function toMobile(m: ChatMessage): MobileSyncedMessage {
  return {
    id: m.id,
    botId: m.botId,
    accountId: m.accountId,
    role: m.role,
    text: m.text,
    createdAt: m.createdAt,
    ...(m.tools?.length ? { tools: m.tools } : {}),
    // Paths that only resolve on this computer are useless on a phone.
    ...(m.media?.some((p) => p.path.startsWith('data:')) ? { media: m.media.filter((p) => p.path.startsWith('data:')) } : {})
  }
}

function ms(v: string | number | null | undefined): number {
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v
  const t = v ? Date.parse(v) : NaN
  return Number.isFinite(t) ? t : 0
}

async function listSessions(botId: string): Promise<MobileSessionSummary[] | undefined> {
  const bot = useBotStore.getState().bots.find((b) => b.id === botId)
  const bridge = getBridge()
  if (!bot || !bridge) return undefined
  const accountId = bot.activeAccountId
  if (bot.platformId === 'meta-muse' && bridge.muse?.listSessions) {
    return (await bridge.muse.listSessions(accountId)).filter((s) => !s.archived).map((s) => ({
      id: s.id, title: s.title || '未命名会话', updatedAt: s.updatedAtMs ?? s.createdAtMs ?? 0, ...(s.preview ? { preview: s.preview } : {})
    }))
  }
  if (bot.platformId === 'hermes' && bridge.hermes?.rpc) {
    const res = await bridge.hermes.rpc({ accountId, op: 'listSessions', limit: 100 })
    if (!res.ok || !Array.isArray(res.data)) return undefined
    return (res.data as import('@shared/ipc').HermesSessionSummary[]).map((s) => ({
      id: s.id, title: s.title || s.preview || '未命名会话', updatedAt: ms(s.lastActive ?? s.startedAt),
      ...(s.preview ? { preview: s.preview } : {}), ...(s.messageCount ? { messageCount: s.messageCount } : {})
    }))
  }
  if (bot.platformId === 'antigravity' && bridge.antigravity?.rpc) {
    const res = await bridge.antigravity.rpc({ accountId, action: 'listConversations', pageSize: 100 })
    if (!res.ok || !Array.isArray(res.data)) return undefined
    return (res.data as Array<{ conversationId: string; title: string; updatedAtMs: number; stepCount?: number }>).map((c) => ({
      id: c.conversationId, title: c.title || '未命名会话', updatedAt: c.updatedAtMs, ...(c.stepCount ? { messageCount: c.stepCount } : {})
    }))
  }
  if (bot.platformId === 'hark' && bridge.hark?.rpc) {
    const res = await bridge.hark.rpc({ accountId, op: 'listConversations' })
    if (!res.ok) return undefined
    // shortcut: Hark's list has no times; keep its order (newest first) as descending fake times.
    const rows = harkProjects(res.data).filter((p) => !p.archived)
    return rows.map((p, i) => ({ id: p.id, title: p.title, updatedAt: rows.length - i }))
  }
  return undefined
}

export async function answerMobileQuery(q: MobileQuery): Promise<MobileQueryResult> {
  const unsupported = { ok: false, status: 501, message: '这个平台还不支持在手机上切换会话' } as const
  const bot = useBotStore.getState().bots.find((b) => b.id === q.botId)
  if (!bot) return { ok: false, status: 404, message: '智能体已移除' }
  if (q.kind === 'listSessions') {
    const sessions = await listSessions(q.botId)
    return sessions ? { ok: true, sessions, ...(bot.activeSessionId ? { activeSessionId: bot.activeSessionId } : {}) } : unsupported
  }
  const rows = await useBotStore.getState().loadConversation(q.botId, q.sessionId)
  return rows ? { ok: true, messages: rows.map(toMobile) } : unsupported
}

/** Claim through main; without a preload that supports it, the desktop simply goes ahead. */
async function claim(key: string, answer: string, label?: string): Promise<{ won: boolean; record?: InteractionRecord }> {
  const fn = getBridge()?.mobileSync?.claim
  if (!fn) return { won: true }
  try {
    return await fn(key, answer, label)
  } catch {
    return { won: true }
  }
}

/** A desktop option click. If the phone answered first, show its answer and run nothing. */
export async function desktopPickOption(
  message: Pick<ChatMessage, 'botId' | 'id'>, widget: ChatOptionWidget, text: string, run: () => void
): Promise<void> {
  const { won, record } = await claim(optionKey(message.botId, message.id, widget.widgetId), text)
  if (won) return run()
  if (record) markSelected(message.botId, message.id, widget.widgetId, record.answer)
}

function markSelected(botId: string, messageId: string, widgetId: string, selectedText: string): void {
  useBotStore.setState((s) => ({
    messages: {
      ...s.messages,
      [botId]: (s.messages[botId] ?? []).map((m) =>
        m.id !== messageId || !m.widgets ? m : { ...m, widgets: m.widgets.map((w) => (w.widgetId === widgetId ? { ...w, selectedText } : w)) }
      )
    }
  }))
}

/** A desktop approval click; false when the phone answered first. */
export async function desktopClaimApproval(accountId: string, approvalId: string, decision: string, title: string): Promise<boolean> {
  return (await claim(approvalKey(accountId, approvalId), decision, title)).won
}

export const DECISION_LABEL: Record<string, string> = {
  allow_once: '已允许一次', allow_session: '本次会话已允许', allow_always: '已总是允许', deny: '已拒绝', deny_always: '已总是拒绝'
}

export function clock(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
