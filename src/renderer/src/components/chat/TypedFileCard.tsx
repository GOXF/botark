import { Download, ExternalLink, FileArchive, FileCode, FileText, FolderOpen, Globe, Loader2, Maximize2, Package, Sheet, X } from 'lucide-react'
import { downloadPercent, formatDownloadSize, type GoxfDownloadEvent } from '@shared/goxfDownload'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { desktopCopy } from '@/lib/desktopCopy'
import { cn } from '@/lib/cn'
import type { FileKind, FileKindInfo } from './fileKind'

const ICON: Record<FileKind, typeof FileText> = {
  html: Globe, pdf: FileText, markdown: FileCode, table: Sheet, text: FileCode, office: FileText, archive: FileArchive, program: Package, other: FileText
}
const TILE: Record<FileKind, string> = {
  html: 'bg-accent-50 text-accent-600',
  pdf: 'bg-status-error/10 text-status-error-ink',
  markdown: 'bg-status-online/10 text-status-online-ink',
  table: 'bg-status-online/10 text-status-online-ink',
  text: 'bg-status-online/10 text-status-online-ink',
  office: 'bg-hover text-ink-muted',
  archive: 'bg-hover text-ink-muted',
  program: 'bg-status-attention/10 text-status-attention-ink',
  other: 'bg-hover text-ink-muted'
}

export interface TypedFileCardProps {
  name: string
  info: FileKindInfo
  progress?: GoxfDownloadEvent
  downloading?: boolean
  opening?: boolean
  onPreview: () => void
  onFullscreen: () => void
  onSystemOpen: () => void
  onDownload: () => void
  onCancel: () => void
  onReveal: (path: string) => void
}

function Subtitle({ info, progress }: { info: FileKindInfo; progress?: GoxfDownloadEvent }) {
  if (!progress) return <span className="block truncate text-[12px] text-ink-muted">{info.label}</span>
  const pct = downloadPercent(progress.received, progress.total)
  const label = progress.state === 'done' ? `已下载 · ${formatDownloadSize(progress.total || progress.received, 0)}`
    : progress.state === 'error' ? `下载失败 · ${progress.error ?? ''}`
    : progress.state === 'cancelled' ? '已取消'
    : `${pct === null ? '' : pct + '% · '}${formatDownloadSize(progress.received, progress.total)}`
  return (
    <span className="block min-w-40">
      <span className="block truncate text-[12px] tabular-nums text-ink-muted" role="status">{label}</span>
      {progress.state === 'progress' && (
        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-sunken">
          <span
            className={cn('block h-full rounded-full bg-accent-500 transition-[width]', pct === null && 'w-1/3 animate-pulse')}
            style={pct === null ? undefined : { width: `${pct}%` }}
          />
        </span>
      )}
    </span>
  )
}

/** GOXF: a chat file card that says what the file is and offers the action that suits it. */
export function TypedFileCard(p: TypedFileCardProps) {
  const { info, progress } = p
  const Icon = ICON[info.kind]
  const primary = info.previewable ? (info.fullscreen ? p.onFullscreen : p.onPreview) : info.systemOpen ? p.onSystemOpen : p.onDownload
  const systemLabel = info.kind === 'html' ? desktopCopy('在系统浏览器打开', 'Open in browser') : desktopCopy('用系统程序打开', 'Open with system app')
  return (
    <div className="flex w-full items-center gap-3 p-2.5">
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', TILE[info.kind])}>
        <Icon className="size-5" aria-hidden />
      </span>
      <button type="button" onClick={primary} className="min-w-0 flex-1 text-left hover:opacity-85">
        <span className="block truncate text-[13px] font-medium text-ink" title={p.name}>{p.name}</span>
        <Subtitle info={info} progress={progress} />
      </button>
      <span className="flex shrink-0 items-center gap-0.5">
        {info.fullscreen && (
          <Button size="sm" variant="secondary" onClick={p.onFullscreen}>
            <Maximize2 /> {desktopCopy('全屏查看', 'Full screen')}
          </Button>
        )}
        {info.previewable && !info.fullscreen && (
          <Button size="sm" variant="secondary" onClick={p.onPreview}>
            {info.kind === 'table' ? <Sheet /> : <FileText />} {info.kind === 'table' ? desktopCopy('表格查看', 'View table') : desktopCopy('侧栏阅读', 'Read in pane')}
          </Button>
        )}
        {info.previewable ? (
          info.fullscreen && (
            <IconButton size="sm" label={systemLabel} disabled={p.opening} onClick={p.onSystemOpen}>
              {p.opening ? <Loader2 className="animate-spin" /> : <ExternalLink />}
            </IconButton>
          )
        ) : info.systemOpen && (
          <Button size="sm" variant="secondary" disabled={p.opening} onClick={p.onSystemOpen}>
            {p.opening ? <Loader2 className="animate-spin" /> : <ExternalLink />} {desktopCopy('系统打开', 'Open')}
          </Button>
        )}
        {progress?.state === 'progress' ? (
          <IconButton size="sm" label={desktopCopy('取消下载', 'Cancel')} onClick={p.onCancel}><X /></IconButton>
        ) : progress?.state === 'done' && progress.path ? (
          <IconButton size="sm" label={desktopCopy('打开文件夹', 'Show in folder')} onClick={() => p.onReveal(progress.path!)}><FolderOpen /></IconButton>
        ) : (
          <IconButton size="sm" label={desktopCopy('下载', 'Download')} disabled={p.downloading} onClick={p.onDownload}>
            {p.downloading ? <Loader2 className="animate-spin" /> : <Download />}
          </IconButton>
        )}
      </span>
    </div>
  )
}
