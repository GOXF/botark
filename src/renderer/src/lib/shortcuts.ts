import { useEffect } from 'react'
import { useBotStore } from '@/store/botStore'
import { usePanes } from '@/store/paneStore'
import { usePromptStore } from '@/store/promptStore'
import { hasOpenOverlay } from './overlay'
import { runtimePlatform } from './bridge'
import { selectWorkspaceNavigationItem, workspaceNavigationSnapshot } from './workspaceNavigationState'

const isMac = runtimePlatform === 'darwin' || (runtimePlatform === 'web' && /Mac/.test(globalThis.navigator?.platform ?? ''))

export const FIND_TRANSCRIPT_EVENT = 'botark:find-transcript'

export function openTranscriptSearch(): boolean {
  if (hasOpenOverlay()) return false
  return !window.dispatchEvent(new Event(FIND_TRANSCRIPT_EVENT, { cancelable: true }))
}

/** Native menu accelerators bypass DOM key handlers. Don't navigate under a modal or discard its draft. */
export function openSettingsFromMenu(): void {
  const state = useBotStore.getState()
  if (state.addBotOpen || state.paletteOpen || usePromptStore.getState().libraryOpen) return
  if (state.onboardingOpen) state.setOnboardingOpen(false)
  else if (hasOpenOverlay()) return
  state.setSettingsOpen(true)
}

/** "⌘K" on macOS, "Ctrl+K" elsewhere. */
export function shortcutLabel(key: string, { alt = false, shift = false }: { alt?: boolean; shift?: boolean } = {}): string {
  if (isMac) return `${shift ? '⇧' : ''}${alt ? '⌥' : ''}⌘${key}`
  return `${alt ? 'Alt+' : ''}${shift ? 'Shift+' : ''}Ctrl+${key}`.replace('Alt+Shift+Ctrl', 'Ctrl+Alt+Shift')
}

function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable="true"]')
}

/**
 * App-wide keys:
 * ⌘\\ / ⌘⇧\\ split pane · ⌘F find in conversation · ⌘K search · ⌘N new bot · ⌘I details · ⌘⇧W workspace canvas · ⌘1–9 jump to a bot · ⌥↑/⌥↓ previous/next bot.
 * Dialogs own the keyboard while open. The palette can also close with ⌘K.
 * ⌘I toggles the details panel as a whole and never opens an advanced entry hidden via sidebar visibility settings.
 */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = isMac ? event.metaKey : event.ctrlKey
      // Every shortcut needs ⌘/Ctrl or ⌥; plain typing must not scan the DOM below.
      if (!mod && !event.altKey) return
      if (event.defaultPrevented || event.isComposing || document.querySelector('[data-onboarding-dialog]')) return
      const store = useBotStore.getState()
      if (store.onboardingOpen) return
      const plainMod = mod && !event.shiftKey && !event.altKey
      const key = event.key.toLowerCase()

      if (plainMod && key === 'k') {
        event.preventDefault()
        if (store.paletteOpen) store.closePalette()
        else if (!document.querySelector('[role="dialog"][data-state="open"]')) store.openPalette()
        return
      }
      if (document.querySelector('[role="dialog"][data-state="open"]')) return

      // GOXF v13: split the focused pane (会话 page). Ctrl+\ right, Ctrl+Shift+\ down.
      if (mod && !event.altKey && event.code === 'Backslash') {
        event.preventDefault()
        if (usePanes.getState().view !== 'sessions') usePanes.getState().setView('sessions')
        void import('@/components/workspace/WorkspaceTopBar').then(({ splitFocused }) => {
          splitFocused(event.shiftKey ? 'bottom' : 'right')
        })
        return
      }

      if (mod && !event.altKey && event.shiftKey && key === 'w') {
        event.preventDefault()
        if (store.canvasOpen) store.closeCanvas()
        else store.openCanvas()
        return
      }

      if (plainMod && key === 'f') {
        if (openTranscriptSearch()) event.preventDefault()
      } else if (plainMod && key === 'n') {
        event.preventDefault()
        store.setAddBotOpen(true)
      } else if (plainMod && key === 'i') {
        event.preventDefault()
        store.toggleInfoPanel()
      } else if (plainMod && /^[1-9]$/.test(event.key)) {
        const item = workspaceNavigationSnapshot()[Number(event.key) - 1]
        if (item) {
          event.preventDefault()
          selectWorkspaceNavigationItem(item)
        }
      } else if (
        event.altKey &&
        !mod &&
        !event.shiftKey &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
        !isEditable(event.target)
      ) {
        event.preventDefault()
        store.selectAdjacentBot(event.key === 'ArrowUp' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
