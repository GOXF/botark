import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { roomDisplayTitle } from './roomTitle'
import { memo, useMemo, useRef, useState } from 'react'
import { ChevronRight, MoreHorizontal, Palette, Pencil, Pin, PinOff, Plus, Trash2 } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { ArkExportDocSvg, ArkRelayOrbSvg } from '@/components/ui/ArkGlyphs'
import { Button } from '@/components/ui/Button'
import { BotRow } from '@/components/sidebar/BotList'
import { AddRoomMembersDialog } from './AddRoomMembersDialog'
import { RoomAvatarCluster } from './RoomAvatarCluster'
// Upstream #265: the room's own appearance (photo / character).
import { RoomAvatarEditorDialog } from './RoomAvatarEditorDialog'
import { Dialog } from '@/components/ui/Dialog'
import { TextInput } from '@/components/ui/Field'
import { InlineEdit } from '@/components/ui/InlineEdit'
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger
} from '@/components/ui/Menu'
import { BotListItem, formatShortTime } from '@/components/sidebar/BotListItem'
import type { SidebarRowLayout } from '@/components/sidebar/SidebarRow'
import { UnreadBadge } from '@/components/ui/Status'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { moveBetweenBotRows } from '@/lib/rowNavigation'
import { getBotStatus, lastMessage } from '@/lib/selectors'
import { groupChatSidebarBots } from '@/lib/sidebarSections'
import { useBotStore } from '@/store/botStore'
import type { Bot } from '@/types'
import { isGlobalAdmin, isHumanRoomMessage, roomMediaPreview, stripFinalPrefix, type CollabRoom } from './model'
import { exportRoomMarkdownFile, NEW_ROOM_ID } from './roomExport'
import { applyDropOnRoom, isRoomDropDrag, showRoomDndNotice, useRoomDndNotice } from './roomDnd'
import {
  deleteRoom,
  markRoomRead,
  renameRoom,
  resetRoomAppearance,
  setRoomAvatar,
  setRoomCharacter,
  togglePinRoom,
  useRooms
} from './roomStore'

export { NEW_ROOM_ID }

/* -------------------------------------------------------------------------- */
/* Sidebar Room List                                                          */
/* -------------------------------------------------------------------------- */

/** Drop-target props so a bot / room member can be dragged onto a group chat. */
function useRoomDropTarget(roomId: string) {
  const [over, setOver] = useState(false)
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent<HTMLElement>) => {
        if (!isRoomDropDrag(e.dataTransfer.types)) return
        e.preventDefault()
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'copy'
        if (!over) setOver(true)
      },
      onDragLeave: (e: React.DragEvent<HTMLElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      },
      onDrop: (e: React.DragEvent<HTMLElement>) => {
        if (!isRoomDropDrag(e.dataTransfer.types)) return
        e.preventDefault()
        e.stopPropagation()
        setOver(false)
        showRoomDndNotice(applyDropOnRoom(roomId, e.dataTransfer))
      }
    }
  }
}

export function RoomDndNotice() {
  const notice = useRoomDndNotice((s) => s.notice)
  if (!notice) return null
  return (
    <div
      role="status"
      className={cn(
        // Same surface as the update notices; bottom-left so it never stacks with them (bottom-right).
        'pointer-events-none fixed bottom-4 left-4 z-50 max-w-72 animate-toast-in rounded-xl border border-line-strong bg-main px-3 py-2 text-[12px] font-medium shadow-toast',
        notice.ok ? 'text-ink' : 'text-status-error-ink'
      )}
    >
      {notice.message}
    </div>
  )
}

function openSidebarRoom(id: string) {
  const { settingsOpen, setSettingsOpen, selectBot } = useBotStore.getState()
  if (settingsOpen) setSettingsOpen(false)
  // Upstream #265: opening a room clears its unread count.
  markRoomRead(id)
  selectBot(id)
}

/**
 * GOXF group-chat row (expandable member sessions, 添加成员, 新需求 tag), with upstream #265's
 * unread badge, last-message preview / time, room appearance and two-step delete. `layout` is
 * upstream's prop name; 'collapsed' is GOXF's `compact`.
 */
export const RoomSidebarItem = memo(function RoomSidebarItem({
  room,
  compact: compactProp = false,
  layout
}: {
  room: CollabRoom
  compact?: boolean
  layout?: SidebarRowLayout
}) {
  const compact = compactProp || layout === 'collapsed'
  useDesktopLocale()
  const t = useT()
  const selected = useBotStore((s) => s.selectedBotId === room.id && !s.settingsOpen && !s.canvasOpen && !s.liveRunsOpen)
  const speaker = useRooms((s) => s.speakers[room.id])
  const [renaming, setRenaming] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [expanded, setExpanded] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false)
  const rowRef = useRef<HTMLButtonElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const drop = useRoomDropTarget(room.id)
  const lastMsg = room.messages.at(-1)
  // Upstream #265: a message that is only files or references still previews ("📎 名称" / "[Image] x.png"),
  // and the person's own message reads 「你：…」.
  const lastText = lastMsg ? stripFinalPrefix(lastMsg.text).replace(/\s+/g, ' ').trim() : ''
  const lastBody =
    lastText ||
    (lastMsg?.references?.length ? `📎 ${lastMsg.references[0]!.label}` : '') ||
    (lastMsg?.media?.length ? roomMediaPreview(lastMsg.media) : '')
  const subtitle = speaker
    ? `@${speaker}…`
    : room.finalId
      ? desktopCopy("已定稿", "Finalized")
      : lastMsg && lastBody
        ? (isHumanRoomMessage(lastMsg) ? t('You: {text}', { text: lastBody }) : lastBody)
        : desktopCopy("{0} 位成员", "{0} Members", [(room.members.length)])
  const timeLabel = !speaker && lastMsg?.createdAt ? formatShortTime(lastMsg.createdAt) : ''
  const unread = room.unread ?? 0

  return (
    <div
      className={cn(
        'group/room relative shrink-0 transition-shadow',
        compact ? 'rounded-2xl' : 'rounded-xl',
        drop.over && 'bg-accent-50/70 ring-2 ring-accent-500'
      )}
      {...drop.props}
      onContextMenu={(event) => {
        if (renaming) return
        event.preventDefault()
        setMenuOpen(true)
      }}
    >
      {drop.over && !compact && (
        <span className="pointer-events-none absolute top-1/2 right-9 z-10 -translate-y-1/2 rounded-md bg-accent-600 px-1.5 py-0.5 text-[10.5px] font-medium text-white">{desktopCopy("松开加入", "Drop to add")}</span>
      )}
      {renaming && !compact ? (
        <div className="flex h-11 items-center px-2">
          <InlineEdit
            value={room.title}
            label={desktopCopy("群聊名称", "Group chat name")}
            maxLength={50}
            className="h-8 w-full text-[13px] font-medium"
            onCommit={(name) => renameRoom(room.id, name)}
            onDone={() => setRenaming(false)}
          />
        </div>
      ) : (
        <div className="relative flex items-center">
        {!compact && (
          <button
            type="button"
            aria-label={expanded ? '收起成员会话' : '展开成员会话'}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="press-icon grid size-5 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-hover hover:text-ink"
          >
            <ChevronRight aria-hidden className={cn('size-3.5 transition-transform duration-150', expanded && 'rotate-90')} />
          </button>
        )}
        <button
          ref={rowRef}
          type="button"
          data-bot-row
          aria-current={selected}
          aria-label={compact ? roomDisplayTitle(room) : undefined}
          onClick={() => openSidebarRoom(room.id)}
          title={compact ? desktopCopy("{0}（可拖入 Bot）", "{0} (drop a bot here)", [(roomDisplayTitle(room))]) : roomDisplayTitle(room)}
          className={cn(
            'no-drag text-ink transition-colors focus-visible:outline-offset-[-2px]',
            compact
              ? 'press-icon relative grid size-11 place-items-center rounded-2xl'
              : 'press flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left',
            selected ? 'bg-active' : 'hover:bg-hover',
            selected && compact && 'ring-1 ring-line-strong'
          )}
        >
          <RoomAvatarCluster
            members={room.members}
            speaking={Boolean(speaker)}
            size="md"
            ringClassName="ring-canvas"
            seed={room.id}
            avatar={room.avatar}
            avatarShape={room.avatarShape}
            avatarColor={room.avatarColor}
          />
          {compact ? (
            <>
              {room.pinned && <Pin aria-hidden className="absolute top-0.5 left-0.5 size-3 text-ink-muted" />}
              {unread > 0 && !speaker && (
                <UnreadBadge count={unread} max={9} className="absolute -top-1 -right-1" />
              )}
              {speaker && (
                <span
                  aria-hidden
                  className="absolute top-1 right-1 size-2 animate-pulse rounded-full bg-accent-600 ring-2 ring-canvas"
                />
              )}
            </>
          ) : (
            <span className={cn('min-w-0 flex-1 pr-1', 'group-focus-within/room:pr-7 group-hover/room:pr-7', menuOpen && 'pr-7')}>
              <span className="flex items-center gap-1">
                {room.pinned && <Pin aria-hidden className="size-3 shrink-0 text-ink-muted" />}
                <span className="truncate text-[13px] leading-[18px] font-medium tracking-tight">
                  {roomDisplayTitle(room)}
                </span>
                {room.handoffUnread && (
                  <span className="shrink-0 rounded-full bg-accent-50 px-1.5 text-[10.5px] leading-4 font-medium text-accent-600">新需求</span>
                )}
                {timeLabel && (
                  <span className="ml-auto shrink-0 pl-1 text-[11px] leading-4 text-ink-muted tabular-nums">{timeLabel}</span>
                )}
              </span>
              <span className="flex items-center gap-1">
                <span
                  className={cn(
                    'block min-w-0 flex-1 truncate text-[11.5px] leading-4',
                    speaker
                      ? 'shimmer-text font-medium'
                      : room.finalId
                        ? 'text-status-online-ink'
                        : 'text-ink-muted'
                  )}
                >
                  {subtitle}
                </span>
                {unread > 0 && <UnreadBadge count={unread} className="shrink-0" />}
              </span>
            </span>
          )}
        </button>
        {!renaming && (
          <Menu
            open={menuOpen}
            onOpenChange={(open) => {
              setMenuOpen(open)
              if (!open) setConfirmDelete(false)
            }}
          >
            <MenuTrigger
              aria-label={t('Actions for {name}', { name: roomDisplayTitle(room) })}
              className={cn(
                'press-icon absolute grid place-items-center rounded-full text-ink-muted',
                compact ? 'right-0 bottom-0 size-5 bg-canvas' : 'top-1/2 right-1.5 size-6 -translate-y-1/2',
                'opacity-0 group-hover/room:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100',
                'hover:bg-active hover:text-ink data-[state=open]:bg-active'
              )}
            >
              <MoreHorizontal className="size-3.5" />
            </MenuTrigger>
            <MenuContent align="start" side="bottom" className="min-w-40">
              <MenuItem disabled={isGlobalAdmin(room)} onSelect={() => setAdding(true)}>
                <Plus aria-hidden /> {isGlobalAdmin(room) ? '添加成员（管理员自动同步）' : '添加成员…'}
              </MenuItem>
              <MenuItem onSelect={() => togglePinRoom(room.id)}>
                {room.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                {t(room.pinned ? 'Unpin' : 'Pin')}
              </MenuItem>
              <MenuItem onSelect={() => setRenaming(true)}>
                <Pencil aria-hidden /> {t('Rename')}
              </MenuItem>
              <MenuItem onSelect={() => setAvatarEditorOpen(true)}>
                <Palette aria-hidden /> {t('Room appearance')}
              </MenuItem>
              <MenuItem
                disabled={room.messages.length === 0}
                onSelect={() => exportRoomMarkdownFile(room)}
              >
                <ArkExportDocSvg /> {desktopCopy("导出 Markdown", "Export Markdown")}
              </MenuItem>
              <MenuSeparator />
              <MenuItem
                danger
                className={cn(confirmDelete && 'bg-status-error/10 data-[highlighted]:bg-status-error/15')}
                onSelect={(event) => {
                  // Upstream #265: delete takes a second click.
                  if (!confirmDelete) {
                    event.preventDefault()
                    setConfirmDelete(true)
                    return
                  }
                  deleteRoom(room.id)
                }}
              >
                <Trash2 aria-hidden /> {confirmDelete ? t('Click again to delete') : t('Delete')}
              </MenuItem>
            </MenuContent>
          </Menu>
        )}
        </div>
      )}

      {expanded && !compact && !renaming && (
        <div className="mt-0.5 mb-1 ml-[18px] flex flex-col gap-0.5 border-l border-ink/[0.08] pl-1.5">
          {room.members.map((m) => <RoomMemberRow key={m.botId} botId={m.botId} />)}
        </div>
      )}


      <AddRoomMembersDialog roomId={room.id} open={adding} onOpenChange={setAdding} />
      <RoomAvatarEditorDialog
        open={avatarEditorOpen}
        onOpenChange={setAvatarEditorOpen}
        seed={room.id}
        value={{ avatar: room.avatar, avatarShape: room.avatarShape, avatarColor: room.avatarColor }}
        onChange={(next) => {
          if (!next.avatar && !next.avatarShape && !next.avatarColor) {
            resetRoomAppearance(room.id)
            return
          }
          if (next.avatar) setRoomAvatar(room.id, next.avatar)
          else {
            setRoomAvatar(room.id, undefined)
            setRoomCharacter(room.id, { shape: next.avatarShape, color: next.avatarColor })
          }
        }}
      />
      {compact && (
        <Dialog
          open={renaming}
          onOpenChange={setRenaming}
          title={t('Rename')}
          className="max-w-[360px]"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            renameInputRef.current?.focus()
            renameInputRef.current?.select()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            rowRef.current?.focus()
          }}
        >
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              const title = new FormData(event.currentTarget).get('title')
              if (typeof title !== 'string' || !title.trim()) return
              if (title.trim() !== room.title) renameRoom(room.id, title)
              setRenaming(false)
            }}
          >
            <TextInput
              ref={renameInputRef}
              name="title"
              aria-label={desktopCopy("群聊名称", "Group chat name")}
              defaultValue={room.title}
              maxLength={50}
              required
            />
            <Button type="submit" size="sm" variant="primary" className="self-end">
              {t('Save')}
            </Button>
          </form>
        </Dialog>
      )}
    </div>
  )
})

function RoomMemberRow({ botId }: { botId: string }) {
  const bot = useBotStore((s) => s.bots.find((b) => b.id === botId))
  if (!bot) return null
  return <BotRow bot={bot} layout="expanded" />
}

/** Platform-side group chats (Grok rooms, DS Bot rooms) share the Group chats section. */
const GroupBotSidebarItem = memo(function GroupBotSidebarItem({
  bot,
  compact = false
}: {
  bot: Bot
  compact?: boolean
}) {
  const status = useBotStore((s) => getBotStatus(bot, s.accounts))
  const typing = useBotStore((s) => s.typing[bot.id] === true)
  const activity = useBotStore((s) => s.activity[bot.activeAccountId])
  const last = useBotStore((s) =>
    !compact && !typing && !activity?.busy ? lastMessage(s.messages[bot.id]) : undefined
  )
  const selected = useBotStore((s) => s.selectedBotId === bot.id && !s.settingsOpen && !s.canvasOpen)
  const selectBot = useBotStore((s) => s.selectBot)
  const handleSelect = (botId: string) => {
    const state = useBotStore.getState()
    if (state.settingsOpen) state.setSettingsOpen(false)
    selectBot(botId)
  }

  return (
    <div data-group-chat-bot={bot.id} className={compact ? 'shrink-0' : undefined}>
      <BotListItem
        bot={bot}
        layout={compact ? 'collapsed' : 'expanded'}
        status={status}
        last={last}
        typing={typing}
        activity={activity}
        selected={selected}
        onSelect={handleSelect}
      />
    </div>
  )
})

export function PinnedRoomsList({ compact = false }: { compact?: boolean }) {
  const t = useT()
  const rooms = useRooms(useShallow((s) => s.rooms.filter((room) => room.pinned === true)))
  if (rooms.length === 0) return null

  return (
    <section
      aria-label={`${t('Pinned')} · ${t('Collaboration rooms')}`}
      className={cn(
        'no-drag mb-1.5 flex max-h-[min(12rem,40%)] w-full shrink-0 flex-col overflow-y-auto rounded-xl bg-ink/[0.035] p-1',
        compact ? 'items-center gap-1' : 'gap-0.5'
      )}
    >
      {rooms.map((room) => <RoomSidebarItem key={room.id} room={room} compact={compact} />)}
    </section>
  )
}

export function RoomList({ compact = false, fill = false }: { compact?: boolean; fill?: boolean }) {
  const tr = useT()
  const rooms = useRooms(useShallow((s) => s.rooms.filter((room) => room.pinned !== true)))
  const bots = useBotStore((s) => s.bots)
  const groupBots = useMemo(() => groupChatSidebarBots(bots), [bots])
  const creating = useBotStore((s) => s.selectedBotId === NEW_ROOM_ID && !s.settingsOpen)
  const [collapsed, setCollapsed] = useState(false)
  const items = rooms.map((room) => <RoomSidebarItem key={room.id} room={room} compact={compact} />)
  const groupItems = groupBots.map((bot) => (
    <GroupBotSidebarItem key={bot.id} bot={bot} compact={compact} />
  ))
  const hasGroups = rooms.length > 0 || groupBots.length > 0
  const totalGroups = rooms.length + groupBots.length

  if (compact) {
    return (
      <section
        aria-label={tr("Group chats")}
        onKeyDown={moveBetweenBotRows}
        className={cn(
          'no-drag mt-1 flex w-full flex-col items-center gap-1.5 border-t border-ink/[0.06] pt-2',
          fill ? 'min-h-0 flex-1' : 'max-h-[45%] shrink-0'
        )}
      >
        <button
          type="button"
          title={tr("New group chat")}
          aria-label={tr("New group chat")}
          aria-current={creating}
          onClick={() => openSidebarRoom(NEW_ROOM_ID)}
          className={cn(
            'press-icon grid size-10 shrink-0 place-items-center rounded-full transition-colors',
            creating
              ? 'bg-active text-accent-600'
              : 'text-ink-secondary hover:bg-hover hover:text-ink'
          )}
        >
          <ArkRelayOrbSvg active={creating} className="size-4.5" />
        </button>
        {hasGroups && (
          <div className="flex min-h-0 w-full flex-col items-center gap-1.5 overflow-y-auto py-0.5">
            {items}
            {groupItems}
          </div>
        )}
        <RoomDndNotice />
      </section>
    )
  }

  return (
    <section
      aria-label={tr("Group chats")}
      onKeyDown={moveBetweenBotRows}
      className={cn(
        'no-drag mt-1 border-t border-ink/[0.06] pt-1.5',
        fill ? 'flex min-h-0 flex-1 flex-col' : 'shrink-0'
      )}
    >
      <div className="group/rsec flex h-7 items-center gap-0.5 px-0.5">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
          className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 text-left text-ink-muted transition-colors hover:bg-hover hover:text-ink-secondary"
        >
          <ArkRelayOrbSvg className="size-3.5 text-ink-secondary" />
          <span className="truncate text-[12px] font-medium tracking-tight">{tr("Group chats")}</span>
          {collapsed && totalGroups > 0 && (
            <span className="ml-auto text-[11px] tabular-nums opacity-70">{totalGroups}</span>
          )}
          <ChevronRight
            aria-hidden
            className={cn(
              'ml-auto size-3.5 shrink-0 transition-transform duration-150',
              !collapsed ? 'rotate-90 opacity-0 group-hover/rsec:opacity-80' : 'opacity-70'
            )}
          />
        </button>
        <button
          type="button"
          title={tr("New group chat")}
          aria-label={tr("New group chat")}
          onClick={() => openSidebarRoom(NEW_ROOM_ID)}
          className={cn(
            'press-icon grid size-6 shrink-0 place-items-center rounded-full transition-colors',
            creating
              ? 'bg-ink text-canvas'
              : 'text-ink-muted hover:bg-hover hover:text-ink'
          )}
        >
          <Plus className="size-3.5" />
        </button>
      </div>

      {!collapsed && hasGroups && (
        <div className={cn('mt-0.5 flex flex-col gap-0.5 overflow-y-auto', fill ? 'min-h-0 flex-1' : 'max-h-48')}>
          {items}
          {groupItems}
        </div>
      )}
      <RoomDndNotice />
    </section>
  )
}

