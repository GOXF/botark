import { useCallback, useLayoutEffect, useMemo, useRef, useState, type UIEvent } from 'react'
import { revealTranscriptRow } from '@/lib/transcriptFocus'
import { takePendingFocus } from './handoff'
import type { RoomMessage } from './model'
import { ROOM_FOCUS_EVENT, takeRoomMessageFocus } from './roomFocus'
import { hiddenCount, ROOM_WINDOW, roomArrivals } from './roomReading'

/** Follow new messages only while the reader is this close to the bottom. */
const STICKY_PX = 120
const rowSelector = (id: string) => `[data-room-message-id="${CSS.escape(id)}"]`

/**
 * GOXF 阅读体验: the group transcript's scrolling, like MessageList: render the
 * newest ROOM_WINDOW messages, load older ones on scroll-up keeping the reading
 * position, follow the bottom while there, count what arrives while scrolled up,
 * and bring a searched / handed-over message into the window before revealing it.
 */
export function useRoomScroll(roomId: string, messages: RoomMessage[]) {
  const [view, setView] = useState<HTMLDivElement | null>(null)
  const stick = useRef(true)
  const frame = useRef<number | null>(null)
  const anchor = useRef<{ id: string; top: number } | null>(null)
  const mountedAt = useRef(Date.now())
  const [away, setAway] = useState(false)
  const [unseen, setUnseen] = useState(0)
  const [visible, setVisible] = useState(ROOM_WINDOW)
  const [focusId, setFocusId] = useState<string>()

  const focusIndex = useMemo(() => (focusId ? messages.findIndex((m) => m.id === focusId) : -1), [focusId, messages])
  const hidden = hiddenCount(messages.length, visible, focusIndex)
  const visibleMessages = useMemo(() => (hidden ? messages.slice(hidden) : messages), [messages, hidden])
  const lastId = messages[messages.length - 1]?.id
  const previous = useRef({ count: messages.length, lastId })

  const followBottom = useCallback(() => {
    if (!stick.current || frame.current !== null) return
    frame.current = requestAnimationFrame(() => {
      frame.current = null
      if (view && stick.current) view.scrollTop = view.scrollHeight
    })
  }, [view])

  // Land on the newest message, then keep following it while live replies grow.
  useLayoutEffect(() => {
    if (!view) return
    if (stick.current) view.scrollTop = view.scrollHeight
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(followBottom)
    observer?.observe(view)
    if (view.firstElementChild) observer?.observe(view.firstElementChild)
    return () => {
      observer?.disconnect()
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
    }
  }, [view, followBottom])

  useLayoutEffect(() => {
    const old = previous.current
    previous.current = { count: messages.length, lastId }
    const arrived = roomArrivals(messages, old.count, old.lastId)
    if (arrived.own) {
      stick.current = true
      setAway(false)
      setUnseen(0)
    } else if (arrived.others > 0 && !stick.current) {
      setUnseen((n) => n + arrived.others)
    }
    followBottom()
  }, [messages, lastId, followBottom])

  // Older messages came in above: put the message that was on top back where it was.
  useLayoutEffect(() => {
    const pinned = anchor.current
    anchor.current = null
    const row = pinned && view?.querySelector<HTMLElement>(rowSelector(pinned.id))
    if (!pinned || !view || !row) return
    view.scrollTop += row.getBoundingClientRect().top - view.getBoundingClientRect().top - pinned.top
  }, [hidden, view])

  // Search (TranscriptSearchBar / palette) and handovers: widen the window, then reveal.
  useLayoutEffect(() => {
    const receive = () => {
      const id = takeRoomMessageFocus(roomId)
      if (id) setFocusId(id)
    }
    const handed = takePendingFocus(roomId)
    if (handed) setFocusId(handed)
    receive()
    window.addEventListener(ROOM_FOCUS_EVENT, receive)
    return () => window.removeEventListener(ROOM_FOCUS_EVENT, receive)
  }, [roomId])

  useLayoutEffect(() => {
    if (!focusId || !view) return
    const row = view.querySelector<HTMLElement>(rowSelector(focusId))
    if (row) {
      stick.current = false
      setAway(true)
      setVisible((n) => Math.max(n, messages.length - focusIndex))
      revealTranscriptRow(row)
    }
    setFocusId(undefined)
  }, [focusId, focusIndex, messages.length, view])

  // Another room in the same view starts over at its newest messages.
  const [shownRoom, setShownRoom] = useState(roomId)
  if (shownRoom !== roomId) {
    setShownRoom(roomId)
    stick.current = true
    setVisible(ROOM_WINDOW)
    setUnseen(0)
    setAway(false)
  }

  const loadEarlier = useCallback(() => {
    if (!hidden) return
    const first = view?.querySelector<HTMLElement>('[data-room-message-id]')
    const id = first?.dataset.roomMessageId
    if (view && first && id) anchor.current = { id, top: first.getBoundingClientRect().top - view.getBoundingClientRect().top }
    setVisible((n) => n + ROOM_WINDOW)
  }, [hidden, view])

  const onScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const el = event.currentTarget
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_PX
    // Right after mounting, scroll events come from layout, not the reader.
    if (!atBottom && stick.current && Date.now() - mountedAt.current < 800) return
    stick.current = atBottom
    setAway(!atBottom)
    if (atBottom) setUnseen(0)
    if (el.scrollTop < 80 && hidden > 0 && Date.now() - mountedAt.current > 1500) loadEarlier()
  }, [hidden, loadEarlier])

  const jumpToLatest = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
    // Not sticky until the smooth scroll lands, so following does not fight it.
    stick.current = false
    view?.scrollTo({ top: view.scrollHeight, behavior: 'smooth' })
    setUnseen(0)
  }, [view])

  return { scrollRef: setView, onScroll, visibleMessages, hidden, loadEarlier, away, unseen, jumpToLatest }
}
