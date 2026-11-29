import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { RoomLiveBubble } from './RoomLiveBubble'
import { useRoomLive } from './roomLive'
import { usePromptSlashMenu } from '@/components/chat/PromptSlashMenu'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  ArrowUp,
  ChevronRight,
  Pin,
  PinOff,
  Square
} from 'lucide-react'
import { TranscriptSearchBar, TranscriptSearchButton } from '@/components/chat/TranscriptSearchBar'
import { revealTranscriptRow } from '@/lib/transcriptFocus'
import { focusRoomMessage, ROOM_FOCUS_EVENT, takeRoomMessageFocus } from './roomFocus'
import { HarkBrowserCard } from '@/components/hark/HarkBrowserCard'
import { AttachmentChips } from '@/components/chat/AttachmentChips'
import { createAttachmentDraft, type DraftAttachment } from '@/components/chat/attachmentDraft'
import { ImageLightbox } from '@/components/chat/ImageLightbox'
import { PaneHeader } from '@/components/layout/PaneHeader'
import {
  ArkComposeNewSvg,
  ArkDrawerToggleSvg,
  ArkExportDocSvg,
  ArkMentionLoopSvg,
  ArkSlackWeaveSvg
} from '@/components/ui/ArkGlyphs'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Menu, MenuContent, MenuItem, MenuTrigger, MENU_SURFACE } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'
import { useT } from '@/lib/i18n'
import { shortcutLabel } from '@/lib/shortcuts'
import { useBotStore } from '@/store/botStore'
import { usePanes } from '@/store/paneStore'
import { VIEW_TRACK, ViewTab } from '@/components/workspace/ViewTab'
import {
  mentionStartPattern,
  normalizeMentionName,
  roomRecipient,
  type RoomMessage,
  type RoomReference
} from './model'
import { RoomAvatarCluster } from './RoomAvatarCluster'
import { exportRoomJsonFile, exportRoomMarkdownFile, NEW_ROOM_ID } from './roomExport'
import {
  roomSlackDestination,
  stopRoom,
  submitBrief,
  togglePinRoom,
  useRooms
} from './roomStore'
import { WorkspaceTools } from './WorkspaceTools'
import { markHandoffRead, takePendingFocus } from './handoff'
import { HandoffBreadcrumb } from './HandoffViews'

import { CreateRoom, ROOM_SCENARIOS } from './RoomCreate'
import { onlyPictures, ReferenceList, RoomTranscript, saveImage, type ImagePreview } from './RoomTranscript'

export { NEW_ROOM_ID, PinnedRoomsList, RoomList } from './RoomSidebarList'

const MAX_COMPOSER_HEIGHT = 200
const trailingMention = new RegExp(`${mentionStartPattern}([^@＠\\r\\n]*)$`, 'u')

export function RoomView({ id }: { id: string }) {
  useDesktopLocale()
  const t = useT()
  const room = useRooms((s) => s.rooms.find((r) => r.id === id))
  const speaker = useRooms((s) => s.speakers[id])
  const liveTools = useRooms((s) => s.liveTools[id])
  const progress = useRooms((s) => s.turnProgress[id])
  const liveLine = useRoomLive((s) => s.live[id]?.line)
  const error = useRooms((s) => s.errors[id])
  const audience = useRooms((s) => s.externalAudiences[id])

  const bots = useBotStore((s) => s.bots)
  const infoOpen = useBotStore((s) => s.infoPanelOpen)
  const toggleInfoPanel = useBotStore((s) => s.toggleInfoPanel)
  const selectBot = useBotStore((s) => s.selectBot)

  const [text, setText] = useState('')
  const [references, setReferences] = useState<RoomReference[]>([])
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const [draft] = useState(() => createAttachmentDraft(setAttachments))
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [dragging, setDragging] = useState(false)
  const [multiline, setMultiline] = useState(false)
  const [mentionCursor, setMentionCursor] = useState(0)
  const transcriptRef = useRef<HTMLDivElement>(null)
  const followLatest = useRef(true)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const resize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT)}px`
    setMultiline(el.scrollHeight > 40)
  }, [])

  useLayoutEffect(() => {
    resize()
  }, [id, text, resize])

  useLayoutEffect(() => {
    followLatest.current = true
    const receiveFocus = () => {
      const messageId = takeRoomMessageFocus(id)
      if (!messageId) return
      const row = transcriptRef.current?.querySelector<HTMLElement>(`[data-room-message-id="${CSS.escape(messageId)}"]`)
      if (row) {
        followLatest.current = false
        revealTranscriptRow(row)
      }
    }
    receiveFocus()
    window.addEventListener(ROOM_FOCUS_EVENT, receiveFocus)
    return () => window.removeEventListener(ROOM_FOCUS_EVENT, receiveFocus)
  }, [id])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const transcript = transcriptRef.current
      if (transcript && followLatest.current) transcript.scrollTop = transcript.scrollHeight
    })
    return () => cancelAnimationFrame(frame)
  }, [id, room?.messages.length, speaker])

  useEffect(() => {
    const onAppend = (event: Event) => {
      const detail = (event as CustomEvent<{ roomId: string; reference: RoomReference }>).detail
      if (!detail || detail.roomId !== id) return
      setReferences((prev) => [...prev, detail.reference])
      requestAnimationFrame(() => {
        resize()
        textareaRef.current?.focus()
      })
    }
    window.addEventListener('botark:room-append-draft', onAppend)
    const onRestore = (event: Event) => {
      const detail = (event as CustomEvent<{ roomId: string; message: RoomMessage }>).detail
      if (!detail || detail.roomId !== id) return
      setText(detail.message.text)
      setReferences(detail.message.references ?? [])
      requestAnimationFrame(() => {
        resize()
        textareaRef.current?.focus()
      })
    }
    window.addEventListener('botark:room-restore-draft', onRestore)
    return () => {
      window.removeEventListener('botark:room-append-draft', onAppend)
      window.removeEventListener('botark:room-restore-draft', onRestore)
    }
  }, [id, resize])

  const insertMention = useCallback((memberName: string) => {
    setText((previous) => {
      const start = trailingMention.exec(previous)?.index
      return start !== undefined
        ? `${previous.slice(0, start)}@${memberName} `
        : `${previous}${previous && !/\s$/.test(previous) ? ' ' : ''}@${memberName} `
    })
    setMentionCursor(0)
    requestAnimationFrame(() => {
      textareaRef.current?.focus()
    })
  }, [])

  const exportMessage = useCallback((messageId: string) => {
    const current = useRooms.getState().rooms.find((r) => r.id === id)
    if (current) exportRoomMarkdownFile(current, messageId)
  }, [id])

  useEffect(() => {
    if (room?.handoffUnread) markHandoffRead(id)
  }, [id, room?.handoffUnread])

  useEffect(() => {
    const messageId = takePendingFocus(id)
    if (!messageId) return
    const el = transcriptRef.current?.querySelector<HTMLElement>(`[data-room-message="${CSS.escape(messageId)}"]`)
    el?.scrollIntoView({ block: 'center' })
    el?.animate([{ backgroundColor: 'var(--color-accent-50)' }, { backgroundColor: 'transparent' }], { duration: 1600 })
  }, [id])

  const mentionMatch = trailingMention.exec(text)
  const rawQuery = mentionMatch?.[1] ?? ''
  const query = normalizeMentionName(rawQuery)
  const closeAfterExact =
    Boolean(mentionMatch) &&
    /\s$/.test(rawQuery) &&
    room?.members.some((m) => normalizeMentionName(m.name) === query) &&
    !room.members.some((m) => {
      const name = normalizeMentionName(m.name)
      return name.startsWith(`${query} `) || name.startsWith(`${query}·`)
    })
  const mentionCandidates =
    room && mentionMatch && !closeAfterExact
      ? room.members.filter((m) =>
          normalizeMentionName(m.name).includes(query)
        )
      : []

  const recipient = room?.members.find((m) => m.botId === room.coordinatorId)?.name ?? room?.title ?? ''
  const prompts = usePromptSlashMenu(textareaRef, text, setText, resize, recipient, mentionCandidates.length > 0)
  if (!room) return <CreateRoom />

  const pictures = draft.forSend()
  const canSend = Boolean(pictures && (text.trim() || references.length || pictures.length))
  const submit = () => {
    if (!canSend || !pictures) return
    void submitBrief(id, text, { references, attachments: pictures, followUp: true })
    setText('')
    setReferences([])
    draft.clear()
    setMentionCursor(0)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (prompts.handleKey(e)) return
    if (mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setMentionCursor((c) => (c + 1) % mentionCandidates.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setMentionCursor((c) => (c - 1 + mentionCandidates.length) % mentionCandidates.length)
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) {
        e.preventDefault()
        const picked = mentionCandidates[mentionCursor] ?? mentionCandidates[0]
        if (picked) insertMention(picked.name)
        return
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const speakingMember = speaker ? room.members.find((m) => m.name === speaker) : undefined
  const speakingBot = speakingMember
    ? bots.find((b) => b.id === speakingMember.botId)
    : undefined
  const hermesAccount = room.members.find((m) => m.platform === 'hermes')?.accountId
  const slackDestination = roomSlackDestination(room)
  const slackLabel = (slackDestination?.channel ?? room.slackChannel ?? audience?.replace(/^Slack\s+/, ''))?.trim()

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      {/* Quiet Grok Bot 3-Zone Header */}
      <PaneHeader className="gap-3 pr-3">
        <div className="no-drag flex min-w-0 flex-1 items-center gap-2">
          {speaker ? (
            <span
              role="status"
              className="hidden min-w-0 truncate text-[12px] shimmer-text sm:inline"
            >
              {progress ? `${progress.turn}/${progress.limit} · ` : ''}@{speaker}{liveLine ? ` · ${liveLine}` : desktopCopy(" 思考中…", " Thinking…")}</span>
          ) : slackLabel ? (
            <span
              title={desktopCopy("已映射 Slack {0}", "Linked Slack: {0}", [(slackLabel)])}
              className="hidden max-w-36 items-center gap-1 truncate rounded-full bg-hover px-2.5 py-1 text-[11.5px] text-ink-secondary lg:inline-flex"
            >
              <ArkSlackWeaveSvg className="size-3 text-accent-600" />
              <span className="truncate">{slackLabel}</span>
            </span>
          ) : (
            <HandoffBreadcrumb room={room} />
          )}
        </div>

        {/* Center capsule · 任务 (one row, like the merged chat header) */}
        <div role="tablist" aria-label="页面" className={cn(VIEW_TRACK, 'max-w-[50%]')}>
          <button
            type="button"
            data-capsule
            onClick={toggleInfoPanel}
            aria-expanded={infoOpen}
            title={`${room.title} · ${room.members.map((m) => m.name).join(' · ')}`}
            className={cn(
              'no-drag group press flex h-10 max-w-[420px] min-w-0 items-center gap-2 rounded-full pr-3.5 pl-2',
              'border-[0.5px] border-line-strong bg-main shadow-float hover:bg-surface'
            )}
          >
            <RoomAvatarCluster
              members={room.members}
              speakingName={speaker}
              size="xs"
              ringClassName="ring-main"
            />
            <h1 className="min-w-0 truncate text-[14px] leading-[18px] font-medium text-ink">
              {room.title}
            </h1>
            <ChevronRight
              aria-hidden
              className={cn(
                '-ml-2 size-4 w-0 shrink-0 -translate-x-1.5 text-ink-muted opacity-0 blur-[3px]',
                'transition-[width,margin,opacity,filter,translate] duration-[290ms] ease-spring-tap',
                'group-hover:ml-0 group-hover:w-4 group-hover:translate-x-0 group-hover:opacity-100 group-hover:blur-none'
              )}
            />
          </button>
          <ViewTab label="任务" selected={false} onClick={() => usePanes.getState().setView('board')} />
        </div>

        {/* Quiet Icon-Only Right Actions */}
        <div className="no-drag flex min-w-0 flex-1 items-center justify-end gap-1">
          <TranscriptSearchButton />
          {room.messages.length > 0 && (
            <Menu>
              <MenuTrigger asChild>
                <IconButton label={t('Export conversation')}><ArkExportDocSvg /></IconButton>
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onSelect={() => exportRoomMarkdownFile(room)}>{t('Download Markdown (.md)')}</MenuItem>
                <MenuItem onSelect={() => exportRoomJsonFile(room)}>{t('Download JSON (.json)')}</MenuItem>
              </MenuContent>
            </Menu>
          )}
          <IconButton
            label={t(room.pinned ? 'Unpin from sidebar' : 'Pin to sidebar')}
            active={room.pinned === true}
            onClick={() => togglePinRoom(room.id)}
          >
            {room.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
          </IconButton>
          <IconButton label={desktopCopy("新建群聊", "New group chat")} onClick={() => selectBot(NEW_ROOM_ID)}>
            <ArkComposeNewSvg />
          </IconButton>
          <IconButton
            label={infoOpen ? desktopCopy("收起详情", "Collapse Details") : desktopCopy("打开详情", "Open Details")}
            shortcut={shortcutLabel('I')}
            active={infoOpen}
            onClick={toggleInfoPanel}
          >
            <ArkDrawerToggleSvg active={infoOpen} />
          </IconButton>
        </div>
      </PaneHeader>

      <TranscriptSearchBar conversationId={id} messages={room.messages} focusMessage={focusRoomMessage} />
      {error && (
        <div className="mx-auto mt-2 flex max-w-[780px] flex-wrap items-center gap-2 px-4">
          <p role="alert" className="text-[12.5px] text-status-error">
            {desktopNotice(error)}
          </p>
          {!room.coordinatorId && room.mode === 'manual' &&
            room.members.map((m) => (
              <button
                key={m.botId}
                type="button"
                onClick={() => insertMention(m.name)}
                className="press rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-ink-secondary hover:bg-hover hover:text-ink"
              >
                @{m.name}
              </button>
            ))}
        </div>
      )}

      {/* Main Timeline or Quiet Empty Stage */}
      {room.messages.length === 0 && !speaker ? (
        <div className="flex min-h-0 flex-1 animate-veil-in flex-col items-center justify-center gap-5 px-8 pb-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <RoomAvatarCluster members={room.members} size="lg" ringClassName="ring-main" />
            <h2 className="text-[17px] leading-6 font-medium tracking-tight text-ink">
              {room.title}
            </h2>
          </div>

          <div className="flex max-w-xl flex-wrap justify-center gap-2">
            {ROOM_SCENARIOS.map((sc) => (
              <Button
                key={sc.id}
                size="sm"
                onClick={() => {
                  const lead = room.members[0]?.name
                  setText(lead ? `@${lead} ${sc.prompt}` : sc.prompt)
                  requestAnimationFrame(() => {
                    textareaRef.current?.focus()
                  })
                }}
                className="h-8 text-[13px] font-normal"
              >
                {sc.label}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div ref={transcriptRef} onScroll={(event) => {
          const view = event.currentTarget
          followLatest.current = view.scrollHeight - view.scrollTop - view.clientHeight < 120
        }} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-5">
            <RoomTranscript
              roomId={room.id}
              members={room.members}
              messages={room.messages}
              finalId={room.finalId}
              onMentionReply={insertMention}
              onExport={exportMessage}
            />

            {speaker && (
              <RoomLiveBubble roomId={id} speaker={speaker} member={speakingMember} bot={speakingBot}
                tools={liveTools} onStop={() => stopRoom(id)} />
            )}

            {/* GOXF: a Hark member's browser shows here too, as in its own chat. */}
            {room.members.filter((m) => m.platform === 'hark' && m.sessionId).map((m) => (
              <div key={JSON.stringify([m.accountId, m.sessionId])} className="mx-auto w-full max-w-[780px]">
                <HarkBrowserCard accountId={m.accountId} sessionId={m.sessionId} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean Grok Pill Composer */}
      <div className="shrink-0 px-6 pt-2 pb-5">
        <div className="relative mx-auto max-w-[820px] px-2">
          {prompts.menu}
          {mentionCandidates.length > 0 && (
            <div
              role="listbox"
              aria-label={desktopCopy("提及成员", "Mention members")}
              className={cn(
                'absolute bottom-full left-2 z-30 mb-2 flex w-64 flex-col gap-0.5 p-1.5',
                MENU_SURFACE,
                'animate-pop-lift'
              )}
            >
              {mentionCandidates.map((m, idx) => {
                const bot = bots.find((b) => b.id === m.botId)
                const active = idx === mentionCursor
                return (
                  <button
                    key={m.botId}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setMentionCursor(idx)}
                    onClick={() => insertMention(m.name)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors',
                      active ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover'
                    )}
                  >
                    <BotAvatar
                      emoji={bot?.emoji ?? '🤖'}
                      seed={bot?.id ?? m.botId}
                      avatar={bot?.avatar}
                      avatarShape={bot?.avatarShape}
                      avatarColor={bot?.avatarColor}
                      platformId={m.platform}
                      size="xs"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">
                      {m.name}
                    </span>
                  </button>
                )
              })}
            </div>
          )}

          {preview && (
            <ImageLightbox src={preview.src} alt={preview.name} filename={preview.name}
              onSave={() => saveImage(preview)} onClose={() => setPreview(null)} />
          )}
          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault()
                e.stopPropagation()
                setDragging(true)
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              if (!onlyPictures(e.dataTransfer.files).length) return
              e.preventDefault()
              e.stopPropagation()
              setDragging(false)
              void draft.add(onlyPictures(e.dataTransfer.files))
            }}
            className={cn(
              'border border-line-strong bg-surface p-[7px] shadow-card transition-[border-color,box-shadow,border-radius] duration-200',
              multiline || attachments.length > 0 ? 'rounded-[18px]' : 'rounded-[22px]',
              'focus-within:border-ink/20',
              dragging && 'border-accent-600 ring-4 ring-accent-100'
            )}
          >
            <AttachmentChips attachments={attachments} onRemove={(fileId) => draft.remove(fileId)} onPreview={setPreview} />
            {references.length > 0 && (
              <ReferenceList references={references} onRemove={(index) =>
                setReferences((prev) => prev.filter((_, i) => i !== index))
              } />
            )}
            <div className="flex items-end gap-0.5">
              <IconButton
                label={desktopCopy("提及成员 (@)", "Mention members (@)")}
                onClick={() => {
                  setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@`)
                  requestAnimationFrame(() => textareaRef.current?.focus())
                }}
              >
                <ArkMentionLoopSvg />
              </IconButton>

              {prompts.button}
              <WorkspaceTools
                scope={id}
                recipient={roomRecipient(room, slackDestination ? `Slack ${slackDestination.channel}` : audience)}
                hermesAccount={hermesAccount}
                variant="popover"
                append={(reference) => {
                  setReferences((prev) => [...prev, reference])
                  requestAnimationFrame(() => {
                    resize()
                    textareaRef.current?.focus()
                  })
                }}
              />

              <textarea
                {...prompts.textareaProps}
                ref={textareaRef}
                value={text}
                rows={1}
                onChange={(e) => {
                  prompts.sync(e.currentTarget)
                  setText(e.target.value)
                  setMentionCursor(0)
                }}
                onKeyDown={onKeyDown}
                onPaste={(e) => {
                  if (onlyPictures(e.clipboardData.files).length > 0) {
                    e.preventDefault()
                    void draft.add(onlyPictures(e.clipboardData.files))
                  }
                }}
                placeholder={
                  !room.coordinatorId && room.mode === 'manual'
                    ? desktopCopy("当前为手动 @ 模式，输入 @ 成员名点名回复…", "Manual mode: @mention a member to get a reply…")
                    : desktopCopy("发消息，或输入 @ 点名接力…", "Send a message or @mention a member…")
                }
                aria-label={desktopCopy("发消息到 {0}", "Message {0}", [(room.title)])}
                className="block max-h-[200px] min-h-8 flex-1 resize-none bg-transparent px-1.5 py-[5px] text-[14px] leading-[22px] text-ink outline-none placeholder:text-ink-muted"
              />

              {speaker && !canSend ? (
                <button
                  type="button"
                  onClick={() => stopRoom(id)}
                  aria-label={desktopCopy("停止", "Stop")}
                  title={desktopCopy("停止", "Stop")}
                  className="press-icon grid size-8 shrink-0 place-items-center rounded-full bg-ink text-canvas hover:bg-ink/85"
                >
                  <Square className="size-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={submit}
                  disabled={!canSend}
                  aria-label={desktopCopy("发送", "Send")}
                  title={desktopCopy("发送（Enter）", "Send (Enter)")}
                  className={cn(
                    'press-icon grid size-8 shrink-0 place-items-center rounded-full transition-colors',
                    canSend
                      ? 'bg-accent-600 text-white hover:bg-accent-700'
                      : 'bg-hover text-ink-faint'
                  )}
                >
                  <ArrowUp className="size-4" strokeWidth={2.25} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
