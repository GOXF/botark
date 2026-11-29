import type { MuseOptionWidget, MuseRichWidget } from '@adapters/types'
import type { RoomMember, RoomMessage } from './model'

type WidgetSource = { widgets?: MuseOptionWidget[]; richWidgets?: MuseRichWidget[] }
export type RoomWidgets = Pick<RoomMessage, 'widgets' | 'richWidgets'>

/**
 * GOXF: gathers the option chips and rich widgets a member's reply carries, across its messages
 * and live deltas. The newest copy of a widget (same widgetId) replaces the older one, in place.
 */
export function createWidgetCollector() {
  const options = new Map<string, MuseOptionWidget>()
  const rich = new Map<string, MuseRichWidget>()
  return {
    add(source: WidgetSource | undefined) {
      source?.widgets?.forEach((w, i) => {
        if (w?.kind === 'option') options.set(w.widgetId || `option-${i}`, w)
      })
      source?.richWidgets?.forEach((w, i) => {
        if (w && typeof w === 'object' && typeof w.kind === 'string') rich.set(w.widgetId || `${w.kind}-${i}`, w)
      })
    },
    get empty() {
      return !options.size && !rich.size
    },
    snapshot(): RoomWidgets {
      return {
        ...(options.size ? { widgets: [...options.values()] } : {}),
        ...(rich.size ? { richWidgets: [...rich.values()] } : {})
      }
    }
  }
}

export function hasWidgets(message: RoomWidgets): boolean {
  return Boolean(message.widgets?.length || message.richWidgets?.length)
}

/** The group message that answers a widget: a plain @member reply, as if the user typed it. */
export function widgetReplyText(member: Pick<RoomMember, 'name'>, text: string): string {
  const body = text.trim()
  return body ? `@${member.name} ${body}` : ''
}

/** Keep the chosen chip on the message, so it shows as chosen after a reload too. */
export function withOptionChosen(message: RoomMessage, widgetId: string, text: string): RoomMessage {
  if (!message.widgets?.some((w) => w.widgetId === widgetId)) return message
  return { ...message, widgets: message.widgets.map((w) => (w.widgetId === widgetId ? { ...w, selectedText: text } : w)) }
}

/** Keep a submitted Grok form marked as submitted. */
export function withFormSubmitted(message: RoomMessage, widgetId: string): RoomMessage {
  if (!message.richWidgets?.some((w) => w.widgetId === widgetId && w.kind === 'grok_form')) return message
  return {
    ...message,
    richWidgets: message.richWidgets.map((w) =>
      w.widgetId === widgetId && w.kind === 'grok_form' ? { ...w, submitted: true } : w
    )
  }
}

/** Saved rooms: drop malformed widget entries; older saves have none and stay as they were. */
export function sanitizeStoredWidgets(message: RoomMessage): RoomMessage {
  const isObj = (v: unknown): v is { kind: unknown } => Boolean(v && typeof v === 'object')
  const widgets = Array.isArray(message.widgets)
    ? message.widgets.filter((w) => isObj(w) && w.kind === 'option' && Array.isArray((w as MuseOptionWidget).options))
    : undefined
  const richWidgets = Array.isArray(message.richWidgets)
    ? message.richWidgets.filter((w) => isObj(w) && typeof w.kind === 'string')
    : undefined
  const same = (kept: unknown[] | undefined, stored: unknown) =>
    stored === undefined || (kept !== undefined && kept.length === (stored as unknown[]).length && kept.length > 0)
  if (same(widgets, message.widgets) && same(richWidgets, message.richWidgets)) return message
  const { widgets: _w, richWidgets: _r, ...rest } = message
  return {
    ...rest,
    ...(widgets?.length ? { widgets } : {}),
    ...(richWidgets?.length ? { richWidgets } : {})
  }
}

/** Storage replacer piece: inline picture data on a widget stays in memory only (localStorage is small). */
export function dropInlineWidgetData(key: string, value: unknown): unknown {
  return key === 'previewSrc' && typeof value === 'string' && value.startsWith('data:') ? undefined : value
}
