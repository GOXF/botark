import { useEffect } from 'react'
import type { HarkRpcRequest } from '@shared/ipc'
import { getBridge } from '@/lib/bridge'
import { useBotStore } from '@/store/botStore'
import { noteHarkRun, useHarkWork } from '@/services/harkWork'
import { HARK_BACKGROUND_LINE, harkLiveReading } from './harkLiveReading'

export { HARK_BACKGROUND_LINE }

async function rpc(request: HarkRpcRequest) {
  const result = await getBridge()?.hark.rpc(request)
  if (!result?.ok) throw new Error(result?.message ?? 'Hark unavailable')
  return result.data
}

/**
 * GOXF: the chat's status line for the Hark project on screen. Two sources:
 * the project's own stream (Hark's live line, a pending ask) and, when that is
 * quiet, the sidebar's「工作中」(Hark's status list) so the two never disagree.
 */
export function useHarkChatLive(opts: {
  enabled: boolean
  accountId: string
  botId: string
  conversationId: string | undefined
  onError: (message: string) => void
}): void {
  const { enabled, accountId, botId, conversationId, onError } = opts
  useEffect(() => {
    const hark = getBridge()?.hark
    if (!enabled || !conversationId || !hark) return
    const subscription = crypto.randomUUID()
    let streamBusy = false
    let shown = false
    const sidebarWorking = () => useHarkWork.getState().projects[accountId]?.[conversationId]?.working === true

    const show = (code: 'thinking' | 'waiting', text: string | null) => {
      const store = useBotStore.getState()
      shown = true
      store.setTyping(botId, true)
      store.setActivity(accountId, { code, text, emoji: null, busy: true })
    }
    const clear = () => {
      if (!shown) return
      shown = false
      useBotStore.getState().setTyping(botId, false)
      useBotStore.getState().setActivity(accountId, null)
    }
    // Stream quiet: fall back to the sidebar's state.
    const settle = () => {
      if (streamBusy) return
      if (sidebarWorking()) show('thinking', HARK_BACKGROUND_LINE)
      else clear()
    }

    const off = hark.onEvent((e) => {
      if (e.type !== 'projectHistory' || e.subscription !== subscription) return
      const store = useBotStore.getState()
      store.applyHarkHistory(botId, accountId, conversationId, e.messages)
      // A pending ask (code / sign-in / approval) wins over the live line: 「需要你：…」.
      const reading = harkLiveReading(e)
      if (reading.kind === 'waiting') {
        streamBusy = true
        show('waiting', reading.text)
      } else if (reading.kind === 'thinking') {
        noteHarkRun(accountId, conversationId)
        streamBusy = true
        // Two feeds write this line (the send tail and this stream); an empty
        // reading must not wipe the live sentence the other one just set.
        const prev = store.activity[accountId]
        const keep = prev && prev.code === 'thinking' && prev.text !== HARK_BACKGROUND_LINE ? prev.text : null
        show('thinking', reading.text || keep)
      } else if (reading.kind === 'settle') {
        streamBusy = false
        settle()
      }
    })
    const unsubscribe = useHarkWork.subscribe(settle)
    settle()
    void rpc({ op: 'observeProject', accountId, conversationId, subscription }).catch((e) =>
      onError(String(e instanceof Error ? e.message : e))
    )
    return () => {
      off()
      unsubscribe()
      clear()
      void rpc({ op: 'leaveProject', accountId, subscription }).catch(() => {})
    }
    // onError is a state setter; the subscription follows the project, not it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, accountId, botId, conversationId])
}
