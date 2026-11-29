import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { HARK_BACKGROUND_LINE, harkLiveReading } from '@/components/hark/harkLiveReading'
import { getBridge } from '@/lib/bridge'
import { noteHarkRun, useHarkWork } from '@/services/harkWork'

/**
 * GOXF v25: Hark's live status line per (account, project), read for the group chat.
 * Unlike useHarkChatLive this never touches the bot's chat (typing, activity,
 * messages): several projects of one account can be watched at once.
 */
export interface HarkLiveEntry {
  text: string
  waiting: boolean
}

export const useHarkMemberLive = create<Record<string, HarkLiveEntry>>(() => ({}))

export const harkLiveKey = (accountId: string, conversationId: string) => JSON.stringify([accountId, conversationId])

/** Most projects watched per member: the room's own session, then ones that need you, then working ones. */
export const MAX_TARGETS_PER_MEMBER = 3

/** Which of a Hark member's projects the room watches, in priority order, without duplicates. */
export function memberHarkTargets(input: {
  sessionId?: string
  asks?: Record<string, number>
  working?: Record<string, { working?: boolean }>
}, cap = MAX_TARGETS_PER_MEMBER): string[] {
  const asking = Object.entries(input.asks ?? {}).filter(([, n]) => n > 0).map(([cid]) => cid)
  const working = Object.entries(input.working ?? {}).filter(([, p]) => p.working).map(([cid]) => cid)
  const ordered = [...asking, ...working]
  const out: string[] = []
  // The room's own session always gets a slot (its browser card and asks live there).
  if (input.sessionId) out.push(input.sessionId)
  for (const cid of ordered) if (!out.includes(cid) && out.length < cap) out.push(cid)
  return out
}

/** One member's line out of its watched projects: a project that needs you wins, then any live line. */
export function pickMemberLive(
  live: Record<string, HarkLiveEntry>,
  accountId: string,
  conversationIds: readonly string[]
): HarkLiveEntry | undefined {
  const entries = conversationIds.map((cid) => live[harkLiveKey(accountId, cid)]).filter((e): e is HarkLiveEntry => !!e)
  return entries.find((e) => e.waiting) ?? entries.find((e) => e.text && e.text !== HARK_BACKGROUND_LINE) ?? entries[0]
}

function put(key: string, entry: HarkLiveEntry | undefined) {
  useHarkMemberLive.setState((s) => {
    const prev = s[key]
    if (!entry) {
      if (!prev) return s
      const next = { ...s }
      delete next[key]
      return next
    }
    return prev && prev.text === entry.text && prev.waiting === entry.waiting ? s : { ...s, [key]: entry }
  })
}

/**
 * Watches one Hark project while mounted and keeps its line in useHarkMemberLive.
 * `onMessages` gets each frame's messages (the room reads replies from them).
 */
export function useWatchHarkProject(accountId: string, conversationId: string, onMessages?: (messages: unknown[]) => void): void {
  const onMessagesRef = useRef(onMessages)
  useEffect(() => { onMessagesRef.current = onMessages })
  useEffect(() => {
    const hark = getBridge()?.hark
    if (!hark || !accountId || !conversationId) return
    const key = harkLiveKey(accountId, conversationId)
    const subscription = crypto.randomUUID()
    let streamBusy = false
    let shown = ''
    const sidebarWorking = () => useHarkWork.getState().projects[accountId]?.[conversationId]?.working === true
    const settle = () => {
      if (streamBusy) return
      put(key, sidebarWorking() ? { text: HARK_BACKGROUND_LINE, waiting: false } : undefined)
    }
    const off = hark.onEvent((e) => {
      if (e.type !== 'projectHistory' || e.subscription !== subscription) return
      onMessagesRef.current?.(e.messages)
      const reading = harkLiveReading(e)
      if (reading.kind === 'waiting') {
        streamBusy = true
        put(key, { text: reading.text, waiting: true })
      } else if (reading.kind === 'thinking') {
        noteHarkRun(accountId, conversationId)
        streamBusy = true
        // An empty reading keeps the sentence already shown.
        shown = reading.text || shown
        put(key, { text: shown || HARK_BACKGROUND_LINE, waiting: false })
      } else if (reading.kind === 'settle') {
        streamBusy = false
        shown = ''
        settle()
      }
    })
    const unsubscribe = useHarkWork.subscribe(settle)
    settle()
    void hark.rpc({ op: 'observeProject', accountId, conversationId, subscription }).catch(() => {})
    return () => {
      off()
      unsubscribe()
      put(key, undefined)
      void hark.rpc({ op: 'leaveProject', accountId, subscription }).catch(() => {})
    }
  }, [accountId, conversationId])
}
