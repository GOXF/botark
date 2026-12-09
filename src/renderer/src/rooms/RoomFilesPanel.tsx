import { useMemo, useState } from 'react'
import { ArrowUpRight, File, FileCode, FileText, Globe, Image as ImageIcon } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { MediaParts } from '@/components/chat/MediaPreview'
import { fileKind } from '@/components/chat/fileKind'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useBotStore } from '@/store/botStore'
import type { CollabRoom } from './model'
import { clock } from './handoff'
import { fileGroups, fileTypeLabel, formatFileSize, type RoomFile } from './roomFiles'
import { focusRoomMessage } from './roomFocus'

/** GOXF #83（效果图 v47-room-member-files）：文件类型的小方块。 */
function FileTile({ file }: { file: RoomFile }) {
  const kind = file.mimeType.startsWith('image/') ? 'image' : fileKind(file.name, file.mimeType).kind
  const [Icon, cls] =
    kind === 'html' ? [Globe, 'bg-accent-50 text-accent-700 dark:text-accent-400']
      : kind === 'markdown' || kind === 'text' || kind === 'table' ? [FileCode, 'bg-status-online/10 text-status-online-ink']
        : kind === 'pdf' ? [FileText, 'bg-status-error/10 text-status-error-ink']
          : kind === 'image' ? [ImageIcon, 'bg-status-busy/12 text-status-busy-ink']
            : [File, 'bg-sunken text-ink-secondary']
  return <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', cls)}><Icon className="size-4" aria-hidden /></span>
}

// 版本胶囊不用 sunken：深色下 sunken 和卡片面同色（#262626），看不出来。
function FileRow({ roomId, file, open, onToggle }: { roomId: string; file: RoomFile; open: boolean; onToggle: () => void }) {
  const old = file.version < file.versions
  const meta = [fileTypeLabel(file), file.size !== undefined ? formatFileSize(file.size) : '', clock(file.createdAt)].filter(Boolean).join(' · ')
  // 成员产出的和交来的文件点开就是聊天里的文件卡片（同一套打开 / 下载规则）。
  const card = (file.source === 'media' || file.source === 'carried') && file.path
  return (
    <div className={cn('flex flex-col gap-1 rounded-xl', open && 'bg-hover')}>
      <div className={cn('flex items-center gap-2.5 px-2 py-1.5', old && !open && 'opacity-60')}>
        <button type="button" onClick={onToggle} aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <FileTile file={file} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[13px] font-medium text-ink">{file.name}</p>
              {file.versions > 1 && (
                <span className={cn('shrink-0 rounded-full px-1.5 py-px text-[11px] text-ink-secondary', open ? 'bg-surface' : 'bg-hover')}>
                  {desktopCopy(`第 ${file.version} 版`, `v${file.version}`)}
                </span>
              )}
            </div>
            <p className="truncate text-[12px] text-ink-muted">{meta}</p>
          </div>
        </button>
        {open && (
          <button type="button" title={desktopCopy('查看原消息', 'Show message')} aria-label={desktopCopy('查看原消息', 'Show message')}
            onClick={() => focusRoomMessage(roomId, file.messageId)}
            className="press-icon grid size-6 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-active hover:text-ink">
            <ArrowUpRight className="size-3.5" />
          </button>
        )}
      </div>
      {open && card && (
        <div className="px-2 pb-2 [&_ul]:max-w-full">
          <MediaParts parts={[{ kind: file.mimeType.startsWith('image/') ? 'image' : 'file', path: file.path!, name: file.name, mimeType: file.mimeType }]}
            accountId={file.scope?.accountId} scope={file.scope ? { agentId: file.scope.agentId, sessionId: file.scope.sessionId } : undefined} />
        </div>
      )}
      {open && !card && (
        <p className="px-2 pb-2 text-[12px] text-ink-muted">
          {file.dataBase64
            ? desktopCopy('你发的附件，在原消息里打开。', 'Your attachment — open it from the message.')
            : desktopCopy('你发的附件只在发出时留在内存里，重启后只剩文件名。', 'Your attachments stay in memory only; after a restart only the name is left.')}
        </p>
      )}
    </div>
  )
}

/** GOXF #83：右栏第 5 页「文件」——你和成员的文件按人分组，同名按版本区分。 */
export function RoomFilesPanel({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  const bots = useBotStore((s) => s.bots)
  const groups = useMemo(() => fileGroups(room), [room])
  const count = groups.reduce((n, g) => n + g.files.length, 0)
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <>
      <Section title={desktopCopy('群文件', 'Files')} count={count || undefined}>
        {count === 0 ? (
          <p className="text-[12px] text-ink-muted">
            {desktopCopy('还没有文件。你发的附件、成员回复里带的文件都会列在这里。', 'No files yet. Your attachments and files in members\' replies show up here.')}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {groups.map((g) => {
              const bot = g.botId ? bots.find((b) => b.id === g.botId) : undefined
              return (
                <div key={g.key} className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 px-2 pb-0.5 text-[12px] font-medium text-ink-secondary">
                    <span className="text-[13px]" aria-hidden>{g.key === 'user' ? '🙂' : g.botId ? bot?.emoji ?? '🤖' : '📦'}</span>
                    <span className="truncate">{g.key === 'user' ? desktopCopy('你', 'You') : g.name}</span>
                  </div>
                  {g.files.map((f) => (
                    <FileRow key={f.id} roomId={room.id} file={f} open={openId === f.id}
                      onToggle={() => setOpenId((id) => (id === f.id ? null : f.id))} />
                  ))}
                </div>
              )
            })}
          </div>
        )}
      </Section>
      <p className="px-4 pb-3 text-[11px] text-ink-muted">
        {desktopCopy(
          '点开就是聊天里的文件卡片：网页、PDF 交系统打开，程序只能下载。轮到下一位时，新文件会自动带给它。',
          'Opens as the chat file card: pages and PDFs open with the system, programs download only. New files go along to the next member automatically.'
        )}
      </p>
    </>
  )
}
