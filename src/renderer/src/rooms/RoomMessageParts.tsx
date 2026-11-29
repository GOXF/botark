import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { ImageLightbox } from '@/components/chat/ImageLightbox'
import { ArkMcpNodeSvg } from '@/components/ui/ArkGlyphs'
import { cn } from '@/lib/cn'
import { splitMentionSegments, type RoomMember, type RoomMessage, type RoomReference } from './model'

/* Pieces of a group-chat message, split out of RoomTranscript (纯搬家). */

export function HighlightMentions({
  text,
  members,
  invert = false
}: {
  text: string
  members: ReadonlyArray<RoomMember>
  invert?: boolean
}) {
  const segments = splitMentionSegments(text, members)
  return (
    <>
      {segments.map((seg, i) =>
        seg.member ? (
          <span
            key={i}
            className={cn(
              'inline-flex items-center rounded-md px-1.5 py-0.2 text-[12.5px] font-semibold',
              invert ? 'bg-canvas/18 text-main' : 'bg-hover text-ink'
            )}
          >
            {seg.text}
          </span>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  )
}

export function ToolExecutionCard({ message }: { message: RoomMessage }) {
  const [expanded, setExpanded] = useState(false)
  const lines = message.text.split('\n')
  const summary = lines[0]?.trim().slice(0, 72) || 'workspace'

  return (
    <div className="mx-auto w-full max-w-[780px] pl-11 animate-veil-in">
      <div className="inline-flex max-w-full flex-col overflow-hidden rounded-xl border border-line bg-sunken/45">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 px-3 py-1.5 text-left text-[12px] text-ink-secondary hover:bg-hover/60"
        >
          <ArkMcpNodeSvg className="size-3.5 text-accent-600" />
          <span className="truncate font-mono text-[11.5px]">{summary}</span>
          <ChevronDown
            className={cn(
              'ml-1 size-3.5 shrink-0 text-ink-muted transition-transform duration-150',
              expanded && 'rotate-180'
            )}
          />
        </button>
        {expanded && (
          <pre className="max-h-56 overflow-auto border-t border-line bg-surface/60 px-3.5 py-2.5 font-mono text-[11.5px] leading-[17px] whitespace-pre-wrap text-ink-secondary">
            {message.text}
          </pre>
        )}
      </div>
    </div>
  )
}

export type ImagePreview = { src: string; name: string }

export const onlyPictures = (files: FileList) => Array.from(files).filter((file) => file.type.startsWith('image/'))

export function saveImage(preview: ImagePreview) {
  const a = document.createElement('a')
  a.href = preview.src
  a.download = preview.name
  a.click()
}

/** Pictures on a human room message; after a restart only their names remain. */
export function RoomPictures({ files }: { files: NonNullable<RoomMessage['attachments']> }) {
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  return (
    <div className="flex max-w-[76%] flex-wrap justify-end gap-1.5">
      {preview && (
        <ImageLightbox src={preview.src} alt={preview.name} filename={preview.name}
          onSave={() => saveImage(preview)} onClose={() => setPreview(null)} />
      )}
      {files.map((file) => {
        const src = file.dataBase64 ? `data:${file.mimeType};base64,${file.dataBase64}` : undefined
        return src ? (
          <button key={file.id} type="button" title={file.name} onClick={() => setPreview({ src, name: file.name })}
            className="cursor-zoom-in rounded-xl">
            <img src={src} alt={file.name} className="max-h-48 max-w-60 rounded-xl object-cover ring-1 ring-line/60" />
          </button>
        ) : (
          <span key={file.id} className="rounded-full bg-hover px-2.5 py-1 text-[12px] text-ink-muted">[图片] {file.name}</span>
        )
      })}
    </div>
  )
}

export function ReferenceList({ references, onRemove }: {
  references: RoomReference[]
  onRemove?: (index: number) => void
}) {
  useDesktopLocale()
  return (
    <ul aria-label={desktopCopy("随附资料", "Attachments")} className="grid gap-1">
      {references.map((ref, index) => (
        <li key={index} className="flex items-start gap-2 rounded-md bg-sunken px-2 py-1 text-xs text-ink-secondary">
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer break-words">{ref.label}</summary>
            <pre className="my-1 max-h-48 overflow-auto whitespace-pre-wrap break-words">{ref.text}</pre>
          </details>
          {onRemove && (
            <button type="button" aria-label={desktopCopy("移除 {0}", "Remove {0}", [(ref.label)])} onClick={() => onRemove(index)}>
              <X className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
