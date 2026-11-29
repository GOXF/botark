import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { buildStandaloneShareHtml } from '@/components/chat/ShareConversationDialog'
import { MarkdownText } from '@/components/chat/MarkdownText'
import { ArkExportDocSvg } from '@/components/ui/ArkGlyphs'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Select } from '@/components/ui/Select'
import { buildConversationMarkdown, downloadTextFile, sanitizeExportFilename } from '@/lib/conversationExport'
import { usePrefsStore } from '@/store/prefsStore'
import type { ChatMessage } from '@/types'
import type { CollabRoom } from './model'
import { RoomAvatarCluster } from './RoomAvatarCluster'
import { onRoomEvent, ROOM_OPEN_SHARE } from './roomComposerEvents'
import { roomShareBot, roomShareItems, selectShareItems, type RoomShareScope } from './roomShare'

const summary = (m: ChatMessage) => m.text.replace(/\*\*/g, '').replace(/\s+/g, ' ').slice(0, 55)

/**
 * GOXF: the one-to-one 共享对话页面, for a group chat. Same page builder and
 * Markdown; what differs is noted in roomShare.ts. The platform share link is
 * not offered: a group chat has no single platform conversation to share.
 */
export function RoomShareDialog({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  const locale = usePrefsStore((s) => s.locale)
  const [open, setOpen] = useState(false)
  const [focusId, setFocusId] = useState<string>()
  const [scope, setScope] = useState<RoomShareScope>('all')
  const [firstId, setFirstId] = useState<string>()
  const [lastId, setLastId] = useState<string>()
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => onRoomEvent<{ messageId?: string }>(ROOM_OPEN_SHARE, room.id, ({ messageId }) => {
    setFocusId(messageId)
    setScope(messageId ? 'focus' : 'all')
    setFirstId(messageId)
    setLastId(undefined)
    setCopied(false)
    setOpen(true)
  }), [room.id])
  useEffect(() => () => clearTimeout(copyTimer.current), [])

  const items = useMemo(() => open ? roomShareItems(room) : [], [open, room])
  const first = firstId ?? items[0]?.id
  const last = lastId ?? items.at(-1)?.id
  const selected = selectShareItems(items, scope, { focusId, firstId: first, lastId: last })
  const bot = roomShareBot(room)
  const platformName = desktopCopy("群聊 · {0} 位成员", "Group chat · {0} members", [String(room.members.length)])
  const canExport = selected.length > 0
  const markdown = () => buildConversationMarkdown(bot, platformName, selected, locale)

  const options = items.map((m, i) => ({
    value: m.id,
    label: `${i + 1}. ${m.role === 'user' ? desktopCopy("我", "Me") : ''}${summary(m)}`
  }))

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={desktopCopy("生成分享页", "Create share page")}
      className="w-[min(92vw,580px)]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <RoomAvatarCluster members={room.members} size="xs" ringClassName="ring-main" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-ink">{room.title}</p>
              <p className="text-[11px] text-ink-muted">
                {desktopCopy("已选 {0} 条消息", "{0} messages selected", [String(selected.length)])}
              </p>
            </div>
          </div>
          {items.length > 0 && (
            <SegmentedControl<RoomShareScope>
              size="xs"
              value={scope}
              aria-label={desktopCopy("分享范围", "Share scope")}
              onValueChange={setScope}
              options={[
                ...(focusId ? [{ value: 'focus' as const, label: desktopCopy("这一轮", "This exchange") }] : []),
                { value: 'all', label: desktopCopy("整段群聊（{0}）", "Whole chat ({0})", [String(items.length)]) },
                { value: 'range', label: desktopCopy("选一段", "A range") },
                { value: 'single', label: desktopCopy("单条", "One message") }
              ]}
            />
          )}
        </div>

        {(scope === 'range' || scope === 'single') && options.length > 0 && (
          <div className="flex gap-2">
            <Select
              variant="field"
              size="sm"
              className="min-w-0 flex-1"
              aria-label={desktopCopy("从这条", "From message")}
              value={first ?? ''}
              options={options}
              onValueChange={(id) => {
                setFirstId(id)
                if (items.findIndex((m) => m.id === id) > items.findIndex((m) => m.id === last)) setLastId(id)
              }}
            />
            {scope === 'range' && (
              <Select
                variant="field"
                size="sm"
                className="min-w-0 flex-1"
                aria-label={desktopCopy("到这条", "Through message")}
                value={last ?? ''}
                options={options.map((o, i) => ({ ...o, disabled: i < items.findIndex((m) => m.id === first) }))}
                onValueChange={setLastId}
              />
            )}
          </div>
        )}

        <div className="max-h-[340px] overflow-y-auto rounded-2xl border border-line bg-sunken p-4">
          {selected.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-ink-muted">
              {desktopCopy("没有可分享的消息", "Nothing to share here")}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {selected.slice(0, 12).map((m) => (
                <div key={m.id} className={m.role === 'user' ? 'flex flex-col items-end' : 'flex flex-col items-start'}>
                  <div className={m.role === 'user'
                    ? 'max-w-[82%] rounded-2xl bg-bubble-user px-3.5 py-2 text-[13px] leading-5 whitespace-pre-wrap text-main'
                    : 'max-w-[86%] rounded-2xl bg-surface px-3.5 py-2.5 text-[13px] leading-5 text-ink ring-1 ring-line'}>
                    {m.role === 'user' ? m.text : <MarkdownText text={m.text} />}
                  </div>
                </div>
              ))}
              {selected.length > 12 && (
                <p className="text-center text-[11px] text-ink-muted">
                  {desktopCopy("导出时还包含其余 {0} 条", "The export includes {0} more", [String(selected.length - 12)])}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button
            size="sm"
            disabled={!canExport}
            onClick={() => void navigator.clipboard.writeText(markdown()).then(() => {
              setCopied(true)
              clearTimeout(copyTimer.current)
              copyTimer.current = setTimeout(() => setCopied(false), 1600)
            }, () => {})}
          >
            {copied ? <Check className="text-status-online" aria-hidden /> : <Copy aria-hidden />}
            {copied ? desktopCopy("已复制 Markdown", "Copied Markdown") : desktopCopy("复制 Markdown", "Copy Markdown")}
          </Button>
          <Button size="sm" disabled={!canExport}
            onClick={() => downloadTextFile(sanitizeExportFilename(room.title, 'md'), markdown(), 'text/markdown;charset=utf-8')}>
            {desktopCopy("下载 Markdown (.md)", "Download Markdown (.md)")}
          </Button>
          <Button size="sm" variant="primary" disabled={!canExport}
            onClick={() => downloadTextFile(sanitizeExportFilename(room.title + '-share', 'html'),
              buildStandaloneShareHtml(bot, platformName, selected, locale), 'text/html;charset=utf-8')}>
            <ArkExportDocSvg aria-hidden />
            {desktopCopy("导出分享网页 (.html)", "Download share page (.html)")}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
