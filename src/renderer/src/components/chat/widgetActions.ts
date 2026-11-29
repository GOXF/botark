import { createContext, useContext } from 'react'

/**
 * GOXF: where a message's interactive widgets send their answers. The one-to-one chat leaves this
 * unset (the bubble talks to its bot's active session through botStore); a group chat provides it so
 * the same widgets answer the member that posted them, inside the group.
 */
export interface WidgetActions {
  /** A tapped button / list item / idea card / voice: send this text back to the bot. */
  send: (text: string) => void
  /** An option chip (or 自定义… text) was picked. */
  pickOption: (widgetId: string, text: string, index: number) => void
  /** The bot session a Grok form belongs to (the member's own session in a group). */
  grokSession?: { agentId?: string; sessionId?: string }
  /** A Grok form went through; keep it marked as submitted. */
  onFormSubmitted?: (widgetId: string) => void
  /** Set when there is no one-to-one web view to open the bot's session in; the reason is shown. */
  noWebSessionHint?: string
}

export const WidgetActionsContext = createContext<WidgetActions | null>(null)

export function useWidgetActions(): WidgetActions | null {
  return useContext(WidgetActionsContext)
}
