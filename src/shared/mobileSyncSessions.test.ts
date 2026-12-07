import { describe, expect, it } from 'vitest'
import type { MobileWorkspaceSnapshot } from './mobileSync'
import { InteractionLedger, pageHistory, pageSessions, withoutSessionsWidgets, type MobileSessionSummary } from './mobileSyncSessions'

const sessions: MobileSessionSummary[] = Array.from({ length: 45 }, (_, i) => ({ id: `s${i}`, title: i % 2 ? `周报 ${i}` : `闲聊 ${i}`, updatedAt: i }))

describe('pageSessions', () => {
  it('pages newest first with a next offset until the last page', () => {
    const a = pageSessions(sessions, {})
    expect(a.sessions.map((s) => s.id).slice(0, 2)).toEqual(['s44', 's43'])
    expect(a).toMatchObject({ total: 45, nextOffset: 20 })
    const c = pageSessions(sessions, { offset: '40', limit: '20' })
    expect(c.sessions).toHaveLength(5)
    expect(c.nextOffset).toBeNull()
  })
  it('filters by title and clamps bad paging params', () => {
    const hits = pageSessions(sessions, { q: ' 周报 ', limit: 'x' })
    expect(hits.total).toBe(22)
    expect(hits.sessions.every((s) => s.title.startsWith('周报'))).toBe(true)
    expect(pageSessions(sessions, { offset: '-5', limit: '999' }).sessions).toHaveLength(45)
    expect(pageSessions(sessions, { offset: '1000' })).toMatchObject({ sessions: [], nextOffset: null })
  })
})

describe('pageHistory', () => {
  const msgs = Array.from({ length: 95 }, (_, i) => ({ id: `m${i}`, botId: 'b', accountId: 'a', role: 'user' as const, text: String(i), createdAt: i }))
  it('returns the newest page first and older ones with before', () => {
    const last = pageHistory(msgs, {})
    expect(last).toMatchObject({ start: 55, total: 95 })
    expect(last.messages[0]!.id).toBe('m55')
    const older = pageHistory(msgs, { before: String(last.start) })
    expect(older.start).toBe(15)
    expect(pageHistory(msgs, { before: '15' })).toMatchObject({ start: 0 })
  })
})

describe('withoutSessionsWidgets', () => {
  const base: MobileWorkspaceSnapshot = {
    version: 1, updatedAtMs: 0, hostName: 'h', selectedBotId: null, groups: [], bots: [], accounts: {}, approvals: {},
    messages: { b: [{ id: 'm', botId: 'b', accountId: 'a', role: 'bot', text: '选哪个', createdAt: 0 }] }
  }
  it('returns the same object when there is nothing new', () => {
    expect(withoutSessionsWidgets(base)).toBe(base)
  })
  it('strips options, cards, interactions and caps for older clients', () => {
    const rich: MobileWorkspaceSnapshot = {
      ...base, caps: ['sessions-widgets'], interactions: { k: { answer: 'x', by: 'phone', at: 1 } },
      messages: { b: [{ ...base.messages.b![0]!, options: [{ widgetId: 'w', options: ['a'] }], cards: [{ widgetId: 'c', kind: 'progress', title: 't' }] }] }
    }
    expect(withoutSessionsWidgets(rich)).toEqual(base)
  })
})

describe('InteractionLedger', () => {
  it('keeps the first answer; later claims get it back', () => {
    const ledger = new InteractionLedger(() => 7)
    expect(ledger.claim('k', '靠窗', 'phone')).toEqual({ won: true, record: { answer: '靠窗', by: 'phone', at: 7 } })
    expect(ledger.claim('k', '过道', 'desktop')).toEqual({ won: false, record: { answer: '靠窗', by: 'phone', at: 7 } })
  })
  it('drops the oldest entries past its cap', () => {
    const ledger = new InteractionLedger()
    for (let i = 0; i < 510; i++) ledger.claim(`k${i}`, 'a', 'desktop')
    expect(ledger.get('k0')).toBeUndefined()
    expect(ledger.get('k509')).toBeDefined()
    expect(Object.keys(ledger.view())).toHaveLength(500)
  })
})
