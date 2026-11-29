import { describe, expect, it } from 'vitest'
import type { MuseOptionWidget, MuseRichWidget } from '@adapters/types'
import type { RoomMessage } from './model'
import {
  createWidgetCollector,
  dropInlineWidgetData,
  hasWidgets,
  sanitizeStoredWidgets,
  widgetReplyText,
  withFormSubmitted,
  withOptionChosen
} from './replyWidgets'

const option = (widgetId: string, options: string[]): MuseOptionWidget => ({
  kind: 'option', widgetId, options, buttonStyle: 'dotted_lines', baseVersion: 1
})
const idea: MuseRichWidget = { kind: 'idea_cards', widgetId: 'idea', cards: [{ title: 'A' }] } as unknown as MuseRichWidget
const form = {
  kind: 'grok_form', widgetId: 'form', formKind: 'user-form', entryId: 'e1', fields: []
} as unknown as MuseRichWidget
const post = (extra: Partial<RoomMessage> = {}): RoomMessage => ({ id: 'p1', author: 'Bot', authorBotId: 'b1', text: 'hi', ...extra })

describe('createWidgetCollector', () => {
  it('starts empty and adds nothing for messages without widgets', () => {
    const c = createWidgetCollector()
    c.add(undefined)
    c.add({})
    expect(c.empty).toBe(true)
    expect(c.snapshot()).toEqual({})
  })

  it('keeps the newest copy of each widget, in first-seen order', () => {
    const c = createWidgetCollector()
    c.add({ widgets: [option('w1', ['a'])], richWidgets: [idea] })
    c.add({ widgets: [option('w2', ['x']), option('w1', ['a', 'b'])], richWidgets: [form] })
    const snap = c.snapshot()
    expect(snap.widgets?.map((w) => [w.widgetId, w.options])).toEqual([['w1', ['a', 'b']], ['w2', ['x']]])
    expect(snap.richWidgets?.map((w) => w.widgetId)).toEqual(['idea', 'form'])
    expect(c.empty).toBe(false)
  })

  it('ignores entries that are not widgets', () => {
    const c = createWidgetCollector()
    c.add({ widgets: [null as unknown as MuseOptionWidget], richWidgets: ['x' as unknown as MuseRichWidget] })
    expect(c.empty).toBe(true)
  })
})

describe('widget answers', () => {
  it('writes an @member reply', () => {
    expect(widgetReplyText({ name: 'Grok 小助手' }, '  方案 B ')).toBe('@Grok 小助手 方案 B')
    expect(widgetReplyText({ name: 'Grok' }, '   ')).toBe('')
  })

  it('marks the chosen option and leaves other messages alone', () => {
    const m = post({ widgets: [option('w1', ['a', 'b']), option('w2', ['c'])] })
    const next = withOptionChosen(m, 'w1', 'b')
    expect(next.widgets?.[0]?.selectedText).toBe('b')
    expect(next.widgets?.[1]?.selectedText).toBeUndefined()
    const plain = post()
    expect(withOptionChosen(plain, 'w1', 'b')).toBe(plain)
  })

  it('marks only the Grok form as submitted', () => {
    const m = post({ richWidgets: [idea, form] })
    const next = withFormSubmitted(m, 'form')
    expect((next.richWidgets?.[1] as { submitted?: boolean }).submitted).toBe(true)
    expect(withFormSubmitted(m, 'idea')).toBe(m)
  })

  it('knows when a message carries widgets', () => {
    expect(hasWidgets(post())).toBe(false)
    expect(hasWidgets(post({ widgets: [] }))).toBe(false)
    expect(hasWidgets(post({ richWidgets: [idea] }))).toBe(true)
  })
})

describe('stored rooms', () => {
  it('keeps old messages as they were', () => {
    const old = post()
    expect(sanitizeStoredWidgets(old)).toBe(old)
    const good = post({ widgets: [option('w1', ['a'])], richWidgets: [idea] })
    expect(sanitizeStoredWidgets(good)).toBe(good)
  })

  it('drops malformed widget data', () => {
    const bad = post({
      widgets: [{ kind: 'option' } as unknown as MuseOptionWidget, option('w1', ['a'])],
      richWidgets: 'oops' as unknown as MuseRichWidget[]
    })
    const clean = sanitizeStoredWidgets(bad)
    expect(clean.widgets?.map((w) => w.widgetId)).toEqual(['w1'])
    expect('richWidgets' in clean).toBe(false)
    expect(sanitizeStoredWidgets(post({ widgets: [] }))).not.toHaveProperty('widgets')
  })

  it('leaves inline picture data out of storage', () => {
    expect(dropInlineWidgetData('previewSrc', 'data:image/png;base64,AAAA')).toBeUndefined()
    expect(dropInlineWidgetData('previewSrc', 'https://example.com/a.png')).toBe('https://example.com/a.png')
    expect(dropInlineWidgetData('text', 'data:x')).toBe('data:x')
  })
})
