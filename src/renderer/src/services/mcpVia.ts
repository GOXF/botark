/**
 * GOXF #96: which messages an external AI sent over MCP, for the 「经 Claude（MCP）· 你在手机上允许 · 12:21」 line.
 * Kept beside the message store (like 撤回) instead of on ChatMessage. History reloads swap local ids
 * for platform ids, so a record also matches by text + time.
 */
import { create } from 'zustand'
import type { ChatMessage } from '@/types'
import type { McpVia } from '@shared/mobileSyncMcp'

const KEY = 'goxf.mcpVia.v1'
const KEEP = 300
const MATCH_MS = 2 * 60_000

interface ViaRecord { id: string; botId: string; text: string; via: McpVia }

function load(): ViaRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? (raw as ViaRecord[]).filter((r) => r && typeof r.id === 'string' && r.via) : []
  } catch {
    return []
  }
}

export const useMcpVia = create<{ records: ViaRecord[] }>(() => ({ records: load() }))
useMcpVia.subscribe((s) => {
  try { localStorage.setItem(KEY, JSON.stringify(s.records)) } catch { /* quota: the line just won't survive a restart */ }
})

export function rememberVia(botId: string, id: string, text: string, via: McpVia): void {
  useMcpVia.setState((s) => ({ records: [...s.records.filter((r) => r.id !== id), { id, botId, text: text.trim(), via }].slice(-KEEP) }))
}

export function findVia(records: ViaRecord[], m: Pick<ChatMessage, 'id' | 'botId' | 'role' | 'text' | 'createdAt'>): McpVia | undefined {
  if (m.role !== 'user') return undefined
  const text = m.text.trim()
  return (
    records.find((r) => r.id === m.id) ??
    records.find((r) => r.botId === m.botId && r.text === text && Math.abs(r.via.at - m.createdAt) < MATCH_MS)
  )?.via
}

export function viaFor(m: Pick<ChatMessage, 'id' | 'botId' | 'role' | 'text' | 'createdAt'>): McpVia | undefined {
  return findVia(useMcpVia.getState().records, m)
}
