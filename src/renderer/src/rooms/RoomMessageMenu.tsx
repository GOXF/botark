import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useState, type MouseEvent, type ReactNode } from 'react'
import { Copy, CornerDownRight, Download, ExternalLink, RotateCw, Undo2 } from 'lucide-react'
import { ArkExportDocSvg } from '@/components/ui/ArkGlyphs'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/Menu'
import { copyImageSrc } from '@/lib/goxfCopyImage'
import { formatClock } from '@/lib/format'
import { cn } from '@/lib/cn'
import { isHumanRoomMessage, stripFinalPrefix, type RoomMessage } from './model'
import { resendRoomMessage, useRooms } from './roomStore'
import { findRetryTarget, retryRoomMember } from './roomRetry'
import { QUICK_REACTIONS, toggleRoomReaction } from './roomReactions'
import { isShareable } from './roomShare'
import { RoomReactionPills } from './RoomMessageExtras'
import { DistillMenuItem } from './RoomContextUi'
import { DecisionMenuItem } from './RoomMemoryUi'
import { openRoomShare, quoteRoomImage, quoteRoomMessage, recallToComposer } from './roomComposerEvents'

type Spot = { x: number; y: number; selection: string; img: { src: string; name?: string } | null; link: string | null }

function saveImageAs(src: string, name?: string) {
  const a = document.createElement('a')
  a.href = src
  a.download = name || src.split('/').pop()?.split('?')[0] || 'image.png'
  a.click()
}

/**
 * GOXF: one transcript row with the one-to-one bubble's right-click menu
 * (复制、复制图片、引用、引用图片、撤回、重试、回应、分享) and its reactions.
 * The hover buttons on the row stay as they are.
 */
export function RoomMessageShell({ roomId, message, recallable, children }: {
  roomId: string
  message: RoomMessage
  recallable: boolean
  children: ReactNode
}) {
  useDesktopLocale()
  const [spot, setSpot] = useState<Spot | null>(null)
  const speaking = useRooms((s) => Boolean(s.speakers[roomId]))
  const human = isHumanRoomMessage(message)
  const text = human ? message.text : stripFinalPrefix(message.text)

  const onContextMenu = (e: MouseEvent) => {
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (message.handoff || (!message.authorBotId && message.author === 'Tool')) return
    const imgEl = target instanceof HTMLImageElement ? target : null
    const img = imgEl ? { src: imgEl.currentSrc || imgEl.src, name: imgEl.alt || undefined } : null
    const link = img ? null : (target.closest('a[href]') as HTMLAnchorElement | null)?.href ?? null
    e.preventDefault()
    setSpot({ x: e.clientX, y: e.clientY, selection: window.getSelection()?.toString().trim() ?? '', img, link })
  }

  const retry = () => {
    if (message.notice) {
      const room = useRooms.getState().rooms.find((r) => r.id === roomId)
      const target = room ? findRetryTarget(room, message.id) : undefined
      if (target) retryRoomMember(roomId, target)
    } else resendRoomMessage(roomId, message.id)
  }
  const canRetry = message.notice
    ? Boolean(findRetryTarget(useRooms.getState().rooms.find((r) => r.id === roomId) ?? { members: [], messages: [] }, message.id))
    : human && Boolean(message.failures?.length)

  return (
    <div
      data-room-message={message.id}
      data-room-message-id={message.id}
      tabIndex={-1}
      onContextMenu={onContextMenu}
      className="flex flex-col gap-1 rounded-lg focus-visible:outline-2 focus-visible:outline-accent-600"
    >
      {children}
      {!message.notice && Boolean(message.reactions?.length) && (
        <div className={cn('mx-auto w-full max-w-[780px]', !human && 'pl-11')}>
          <RoomReactionPills roomId={roomId} message={message} align={human ? 'end' : 'start'} />
        </div>
      )}
      {spot && (
        <Menu open onOpenChange={(open) => !open && setSpot(null)}>
          <MenuTrigger asChild>
            <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: spot.x, top: spot.y }} />
          </MenuTrigger>
          <MenuContent align="start" side="bottom" sideOffset={2} className="min-w-52">
            <MenuLabel>
              {message.createdAt ? formatClock(message.createdAt) : ''}
              {message.createdAt && !message.notice ? ' · ' : ''}
              {message.notice ? '' : human ? desktopCopy("我", "Me") : message.author}
            </MenuLabel>
            {spot.link && (
              <>
                <MenuItem onSelect={() => window.open(spot.link!, '_blank', 'noreferrer')}>
                  <ExternalLink aria-hidden /> {desktopCopy("打开链接", "Open link")}
                </MenuItem>
                <MenuItem onSelect={() => void navigator.clipboard.writeText(spot.link!).catch(() => undefined)}>
                  <Copy aria-hidden /> {desktopCopy("复制链接", "Copy link")}
                </MenuItem>
                <MenuSeparator />
              </>
            )}
            {spot.img && (
              <>
                <MenuItem onSelect={() => void quoteRoomImage(roomId, message, spot.img!.src, spot.img!.name)}>
                  <CornerDownRight aria-hidden /> {desktopCopy("引用图片", "Quote picture")}
                </MenuItem>
                <MenuItem onSelect={() => void copyImageSrc(spot.img!.src)}>
                  <Copy aria-hidden /> {desktopCopy("复制图片", "Copy picture")}
                </MenuItem>
                <MenuItem onSelect={() => saveImageAs(spot.img!.src, spot.img!.name)}>
                  <Download aria-hidden /> {desktopCopy("图片另存为", "Save picture as")}
                </MenuItem>
                <MenuSeparator />
              </>
            )}
            {!message.notice && (
              <MenuItem onSelect={() => quoteRoomMessage(roomId, message)}>
                <CornerDownRight aria-hidden /> {desktopCopy("引用", "Quote")}
              </MenuItem>
            )}
            {text && (
              <MenuItem onSelect={() => void navigator.clipboard.writeText(text).catch(() => undefined)}>
                <Copy aria-hidden /> {desktopCopy("复制", "Copy")}
              </MenuItem>
            )}
            {spot.selection && (
              <MenuItem onSelect={() => void navigator.clipboard.writeText(spot.selection).catch(() => undefined)}>
                <Copy aria-hidden /> {desktopCopy("复制选中的文字", "Copy selection")}
              </MenuItem>
            )}
            {canRetry && (
              <MenuItem disabled={speaking} onSelect={retry}>
                <RotateCw aria-hidden /> {message.notice ? desktopCopy("重试", "Retry") : desktopCopy("重试（再发一次）", "Retry (send again)")}
              </MenuItem>
            )}
            {human && recallable && !message.author.startsWith('Slack ') && (
              <>
                <MenuSeparator />
                <MenuItem danger title={desktopCopy("停掉这一轮，原文回到输入框", "Stop this round and put the text back")}
                  onSelect={() => recallToComposer(roomId, message.id)}>
                  <Undo2 aria-hidden /> {desktopCopy("撤回", "Recall")}
                </MenuItem>
              </>
            )}
            {!message.notice && (
              <>
                <MenuSeparator />
                <div className="flex items-center gap-1 px-2 py-1" role="group" aria-label={desktopCopy("回应", "React")}>
                  {QUICK_REACTIONS.map((emoji) => (
                    <MenuItem key={emoji} className="flex-1 justify-center"
                      title={desktopCopy("回应 {0}", "React {0}", [emoji])}
                      onSelect={() => toggleRoomReaction(roomId, message.id, emoji)}>
                      <span className={cn(message.reactions?.includes(emoji) && 'rounded-full bg-accent-50 ring-1 ring-accent-200')}>{emoji}</span>
                    </MenuItem>
                  ))}
                </div>
                {/* GOXF #71 群记忆 */}
                <DecisionMenuItem roomId={roomId} message={message} />
                <DistillMenuItem roomId={roomId} message={message} />
                {isShareable(message) && (
                  <MenuItem onSelect={() => openRoomShare(roomId, message.id)}>
                    <ArkExportDocSvg aria-hidden /> {desktopCopy("生成分享页", "Create share page")}
                  </MenuItem>
                )}
              </>
            )}
          </MenuContent>
        </Menu>
      )}
    </div>
  )
}
