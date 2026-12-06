/**
 * GOXF fork: renderer for the transparent notice overlay view (`?noticeOverlay=1`, see
 * src/main/goxfNoticeOverlay.ts). It shows only the update notices and reports their height,
 * so the main process sizes the view to the cards and every page underneath keeps its full size.
 */
import { useEffect, useState } from 'react'
import { getBridge } from '@/lib/bridge'
import { useNoticeRect } from '@/lib/noticeRect'
import { startPrefsSync, usePrefsStore } from '@/store/prefsStore'
import { useBotStore } from '@/store/botStore'
import { GoxfUpdateBanner } from './GoxfUpdateBanner'

export function NoticeOverlayApp() {
  const [busy, setBusy] = useState(false)
  const rect = useNoticeRect()

  useEffect(() => {
    for (const el of [document.documentElement, document.body]) el.style.setProperty('background', 'transparent', 'important')
    const stop = startPrefsSync()
    // Theme changes are saved by the main window; pick them up here.
    const onStorage = (): void => void usePrefsStore.persist?.rehydrate()
    window.addEventListener('storage', onStorage)
    const off = getBridge()?.goxfNotice?.onBusy(setBusy)
    return () => {
      stop()
      window.removeEventListener('storage', onStorage)
      off?.()
    }
  }, [])

  useEffect(() => {
    getBridge()?.goxfNotice?.reportHeight(rect ? rect.height : 0)
  }, [rect])

  return <GoxfUpdateBanner busy={busy} />
}

/** Main window: tell the overlay whether any bot is replying (an update waits for replies to end). */
export function useNoticeBusySync(): void {
  const busy = useBotStore((s) => Object.values(s.typing).some(Boolean))
  useEffect(() => {
    getBridge()?.goxfNotice?.setBusy(busy)
  }, [busy])
}
