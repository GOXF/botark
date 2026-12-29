import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { ArkProjectStackSvg } from '@/components/ui/ArkGlyphs'
import { cn } from '@/lib/cn'
import { moveBetweenBotRows } from '@/lib/rowNavigation'
import { getBotStatus, lastMessage } from '@/lib/selectors'
import { isGroupChatBot } from '@/lib/sidebarSections'
import { useBotStore } from '@/store/botStore'
import { applyDropOutOfRoom, BOT_DRAG_MIME, isRoomMemberDrag, showRoomDndNotice } from '@/rooms/roomDnd'
import type { Bot } from '@/types'
import { BotListItem } from './BotListItem'
import { ConfigureSectionsDialog } from './ConfigureSectionsDialog'
import { GROUP_DRAG_MIME, SectionHeader } from './SectionHeader'
import { t } from '@/lib/i18n'
import { setFloatingGhost, slotFromPointer, useEdgeAutoScroll } from './sidebarDnd'

/** Bot drop target: insert into `groupId` before `beforeId` (null = at the end). */
type BotDrop = { groupId: string; beforeId: string | null }
const sameDrop = (a: BotDrop | null, b: BotDrop | null) =>
  a?.groupId === b?.groupId && a?.beforeId === b?.beforeId

/** Hovering a collapsed section this long while dragging a bot opens it. */
const EXPAND_DELAY = 550

/** Insertion line: centred in the 2px gap between rows, with a dot at the start like Finder/Linear. */
const LINE = 'pointer-events-none absolute inset-x-1.5 z-10 h-0.5 rounded-full bg-accent-500 before:absolute before:-top-[3px] before:-left-1 before:size-2 before:rounded-full before:border-2 before:border-accent-500 before:bg-canvas'

// GOXF section header (drag to reorder, double-click to rename) lives in ./SectionHeader.
// GOXF scopes: this list is 会话 only. Upstream #265 also lists group rooms / PeerSync rooms here; GOXF shows
// those under 协作 instead (RoomList + ./PeerRoomsSection, picked in Sidebar).
// Upstream moved ↑/↓ row navigation to lib/rowNavigation (#230).
export const BotRow = memo(function BotRow({ bot, layout }: { bot: Bot; layout: 'collapsed' | 'pinned' | 'expanded' }) {
  const status = useBotStore((s) => getBotStatus(bot, s.accounts))
  const typing = useBotStore((s) => s.typing[bot.id] === true)
  const activity = useBotStore((s) => s.activity[bot.activeAccountId])
  const last = useBotStore((s) => layout === 'expanded' && !typing && !activity?.busy
    ? lastMessage(s.messages[bot.id]) : undefined)
  const selected = useBotStore((s) => s.selectedBotId === bot.id && !s.settingsOpen && !s.canvasOpen && !s.liveRunsOpen)
  const selectBot = useBotStore((s) => s.selectBot)
  return (
    <BotListItem bot={bot} layout={layout} status={status} last={last} typing={typing}
      activity={activity} selected={selected} onSelect={selectBot} />
  )
})

export function BotList() {
  useDesktopLocale()
  const groups = useBotStore((s) => s.groups)
  const bots = useBotStore((s) => s.bots)
  const collapsed = useBotStore((s) => s.collapsedGroups)
  const sidebarCollapsed = useBotStore((s) => s.sidebarCollapsed)
  const toggleGroup = useBotStore((s) => s.toggleGroup)
  const addGroup = useBotStore((s) => s.addGroup)
  const reorderBot = useBotStore((s) => s.reorderBot)
  const reorderGroup = useBotStore((s) => s.reorderGroup)
  const [dragGroup, setDragGroup] = useState<string | null>(null)
  /** Section drop slot: insert before this group id (null = after the last section). */
  const [groupDropBefore, setGroupDropBefore] = useState<string | null | undefined>(undefined)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropAt, setDropAtState] = useState<BotDrop | null>(null)
  const setDropAt = (next: BotDrop | null) => setDropAtState((prev) => (sameDrop(prev, next) ? prev : next))
  const scrollRef = useRef<HTMLDivElement>(null)
  useEdgeAutoScroll(scrollRef, dragId !== null || dragGroup !== null)
  const expandTimer = useRef<{ groupId: string; timer: number } | null>(null)
  const clearExpand = () => {
    if (expandTimer.current) window.clearTimeout(expandTimer.current.timer)
    expandTimer.current = null
  }
  useEffect(() => clearExpand, [])
  const endBotDrag = () => {
    clearExpand()
    setDragId(null)
    setDropAt(null)
  }
  const [memberOver, setMemberOver] = useState(false)
  const pinnedBots = useMemo(() => bots.filter((b) => b.pinned && !isGroupChatBot(b)), [bots])
  const [configureOpen, setConfigureOpen] = useState(false)

  // Always-on Grok-like section chrome — include empty sections so New section is visible.
  const sections = useMemo(() => groups.map((group) => ({
    group,
    bots: bots.filter((b) => b.groupId === group.id && !b.pinned && !isGroupChatBot(b))
  })), [bots, groups])

  // Compact Rail Mode (Grok Bot `isCollapsed`)
  if (sidebarCollapsed) {
    return (
      <div className="flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto" onKeyDown={moveBetweenBotRows}>
        <div className="flex flex-col items-center gap-1.5 py-1">
          {pinnedBots.map((bot) => (
            <BotRow key={bot.id} bot={bot} layout="collapsed" />
          ))}
          {pinnedBots.length > 0 && sections.some((s) => s.bots.length > 0) && (
            <div className="my-1 h-px w-6 rounded-full bg-ink/10" aria-hidden />
          )}
          {sections
            .filter((s) => !collapsed[s.group.id])
            .map((s, idx) => (
              <div key={s.group.id} className="flex flex-col items-center gap-1">
                {idx > 0 && s.bots.length > 0 && (
                  <div className="my-0.5 h-px w-5 rounded-full bg-ink/10" aria-hidden />
                )}
                {s.bots.map((bot) => (
                  <BotRow key={bot.id} bot={bot} layout="collapsed" />
                ))}
              </div>
            ))}
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        // Upstream #261: flex to the remaining height so sections below (peers, group lists) are not overlapped.
        'relative flex min-h-24 flex-1 flex-col rounded-xl transition-colors',
        memberOver && 'bg-status-error/[0.06] ring-1 ring-status-error/40'
      )}
      onDragOver={(e) => {
        if (!isRoomMemberDrag(e.dataTransfer.types)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (!memberOver) setMemberOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMemberOver(false)
      }}
      onDrop={(e) => {
        if (!isRoomMemberDrag(e.dataTransfer.types)) return
        e.preventDefault()
        setMemberOver(false)
        showRoomDndNotice(applyDropOutOfRoom(e.dataTransfer))
      }}
    >
      {memberOver && (
        <div className="pointer-events-none absolute inset-x-2 top-1 z-10 rounded-lg bg-status-error/90 px-2 py-1 text-center text-[11.5px] font-medium text-white shadow">{desktopCopy("松开即可将该 Bot 移出群聊", "Drop here to remove this bot from the group chat")}</div>
      )}
      {/* -ml-2 pl-2: room for the hover grip left of section headers without moving them */}
      <div ref={scrollRef} className="-ml-2 min-h-0 flex-1 overflow-y-auto pl-2" onKeyDown={moveBetweenBotRows}>
        <div
          className="flex flex-col gap-2.5 px-0 pt-0.5"
          // Section drops land here too, so releasing in the gap on the insertion line still counts.
          onDragOver={(e) => (dragGroup || dragId) && e.preventDefault()}
          onDrop={(e) => {
            if (dragId) {
              // Released in the gap between sections: use the line that was showing.
              e.preventDefault()
              if (dropAt) reorderBot(dragId, dropAt.groupId, dropAt.beforeId)
              endBotDrag()
              return
            }
            if (!dragGroup) return
            e.preventDefault()
            if (groupDropBefore !== undefined) reorderGroup(dragGroup, groupDropBefore)
            setDragGroup(null)
            setGroupDropBefore(undefined)
          }}
        >
          {/* Grok Bot Pinned Tiles Grid (`sand-pinned-grid`) */}
          {pinnedBots.length > 0 && (
            <section aria-label={t('Pinned')} className="px-0.5 pb-1">
              <div
                className={cn(
                  'grid gap-1.5',
                  pinnedBots.length === 1
                    ? 'grid-cols-2'
                    : pinnedBots.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                )}
              >
                {pinnedBots.map((bot) => (
                  <div
                    key={bot.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'copy'
                      e.dataTransfer.setData('text/plain', bot.id)
                      e.dataTransfer.setData(BOT_DRAG_MIME, bot.id)
                    }}
                  >
                    <BotRow bot={bot} layout="pinned" />
                  </div>
                ))}
              </div>
            </section>
          )}

          {sections.map(({ group, bots: groupBots }, index) => {
            const isCollapsed = collapsed[group.id] === true
            const listId = `group-${group.id}`
            const nextId = sections[index + 1]?.group.id ?? null
            /** Line before `beforeId` in this section, unless the drop would leave the bot where it is. */
            const showLine = (beforeId: string | null) => {
              if (!dragId || !dropAt || dropAt.groupId !== group.id || dropAt.beforeId !== beforeId) return false
              const from = groupBots.findIndex((b) => b.id === dragId)
              if (from < 0) return true
              const after = groupBots[from + 1]?.id ?? null
              return beforeId !== dragId && beforeId !== after
            }
            return (
              <section
                key={group.id}
                aria-labelledby={`${listId}-label`}
                className={cn(
                  'relative',
                  dragGroup === group.id && 'opacity-40',
                  dragGroup && groupDropBefore === group.id &&
                    cn('before:absolute before:inset-x-1 before:h-0.5 before:rounded-full before:bg-accent-600',
                      index === 0 ? 'before:-top-0.5' : 'before:-top-1.5'),
                  dragGroup && groupDropBefore === null && !nextId &&
                    'after:absolute after:inset-x-1 after:-bottom-1.5 after:h-0.5 after:rounded-full after:bg-accent-600'
                )}
                onDragOver={(e) => {
                  if (dragGroup && e.dataTransfer.types.includes(GROUP_DRAG_MIME)) {
                    e.preventDefault()
                    const rect = e.currentTarget.getBoundingClientRect()
                    setGroupDropBefore(e.clientY < rect.top + Math.min(rect.height / 2, 28) ? group.id : nextId)
                    return
                  }
                  if (!dragId) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  // Over the header: top of the section (or, when collapsed, its end, and open it soon).
                  const onHeader = e.clientY < e.currentTarget.getBoundingClientRect().top + 30
                  const first = groupBots.find((b) => b.id !== dragId)?.id ?? null
                  setDropAt({ groupId: group.id, beforeId: onHeader && !isCollapsed ? first : null })
                  if (isCollapsed && expandTimer.current?.groupId !== group.id) {
                    clearExpand()
                    expandTimer.current = {
                      groupId: group.id,
                      timer: window.setTimeout(() => {
                        expandTimer.current = null
                        if (useBotStore.getState().collapsedGroups[group.id]) toggleGroup(group.id)
                      }, EXPAND_DELAY)
                    }
                  }
                }}
                onDrop={(e) => {
                  if (!dragId || e.defaultPrevented) return
                  e.preventDefault()
                  const target = dropAt ?? { groupId: group.id, beforeId: null }
                  reorderBot(dragId, target.groupId, target.beforeId)
                  endBotDrag()
                }}
              >
                <SectionHeader
                  group={group}
                  botCount={groupBots.length}
                  collapsed={isCollapsed}
                  onToggle={() => toggleGroup(group.id)}
                  onDragStart={() => setDragGroup(group.id)}
                  onDragEnd={() => {
                    setDragGroup(null)
                    setGroupDropBefore(undefined)
                  }}
                />
                {dragId && dropAt?.groupId === group.id && (isCollapsed || groupBots.every((b) => b.id === dragId)) && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0.5 top-0 h-7 rounded-md bg-accent-500/10 ring-1 ring-accent-500/50" />
                )}
                {!isCollapsed && (
                  <ul
                    id={listId}
                    className="relative mt-0.5 flex min-h-1 flex-col gap-0.5"
                    // The 2px gaps between rows belong to the list: keep the current line instead of jumping to the end.
                    onDragOver={(e) => {
                      if (!dragId) return
                      e.preventDefault()
                      e.stopPropagation()
                    }}
                  >
                    {groupBots.map((bot, i) => (
                      <li
                        key={bot.id}
                        draggable
                        onDragStart={(e) => {
                          setDragId(bot.id)
                          e.dataTransfer.effectAllowed = 'copyMove'
                          e.dataTransfer.setData('text/plain', bot.id)
                          e.dataTransfer.setData(BOT_DRAG_MIME, bot.id)
                          setFloatingGhost(e, e.currentTarget)
                        }}
                        onDragEnd={endBotDrag}
                        onDragOver={(e) => {
                          if (!dragId) return
                          e.preventDefault()
                          e.stopPropagation()
                          e.dataTransfer.dropEffect = 'move'
                          clearExpand()
                          const slot = slotFromPointer(e.clientY, e.currentTarget.getBoundingClientRect())
                          const beforeId = slot === 'before' ? bot.id : (groupBots[i + 1]?.id ?? null)
                          setDropAt({ groupId: group.id, beforeId })
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          if (dragId && dropAt) reorderBot(dragId, dropAt.groupId, dropAt.beforeId)
                          endBotDrag()
                        }}
                        className={cn(
                          'relative transition-opacity',
                          dragId === bot.id && 'opacity-30'
                        )}
                      >
                        {showLine(bot.id) && <span aria-hidden className={cn(LINE, '-top-[2px]')} />}
                        {showLine(null) && i === groupBots.length - 1 && (
                          <span aria-hidden className={cn(LINE, '-bottom-[2px]')} />
                        )}
                        <BotRow bot={bot} layout="expanded" />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      </div>

      <div className="mt-auto flex shrink-0 items-center justify-between gap-1 border-t border-ink/[0.05] px-1 pt-1.5 pb-0.5">
        <button
          type="button"
          onClick={() => addGroup()}
          className="press inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full px-2 text-[12px] font-medium text-ink-muted transition-colors hover:bg-hover hover:text-ink-secondary"
        >
          <Plus className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{t('New section')}</span>
        </button>
        <button
          type="button"
          onClick={() => setConfigureOpen(true)}
          title={t('Configure sections')}
          aria-label={t('Configure sections')}
          className="press-icon grid size-7 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-hover hover:text-ink-secondary"
        >
          <ArkProjectStackSvg className="size-3.5" />
        </button>
      </div>

      <ConfigureSectionsDialog open={configureOpen} onOpenChange={setConfigureOpen} />
    </div>
  )
}
