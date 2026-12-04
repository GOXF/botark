import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, ExternalLink, FileCode, FileText, Globe, Minimize2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { desktopCopy } from '@/lib/desktopCopy'
import { cn } from '@/lib/cn'

export interface DocumentFullscreenProps {
  title: string
  kind: 'html' | 'pdf'
  /** HTML source (kind html). */
  content: string
  loading?: boolean
  /** Blob URL of the PDF (kind pdf). */
  pdfUrl?: string | null
  onDownload: () => void
  onSystemOpen?: () => void
  /** Back to the side pane. */
  onExit: () => void
  /** Close the document altogether. */
  onClose: () => void
}

/**
 * GOXF: HTML and PDF fill the whole window instead of a narrow pane.
 * Portalled to <body>: a fixed layer inside a content-visibility row would be positioned against the row.
 */
export function DocumentFullscreen(p: DocumentFullscreenProps) {
  const [mode, setMode] = useState<'rendered' | 'source'>('rendered')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); p.onExit() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [p.onExit])

  const Icon = p.kind === 'html' ? Globe : FileText
  const tab = (m: 'rendered' | 'source', label: string, I: typeof FileText) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition-colors',
        mode === m ? 'bg-surface text-ink shadow-soft' : 'text-ink-secondary hover:text-ink'
      )}
    >
      <I className="size-3" />{label}
    </button>
  )

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={p.title} className="no-drag fixed inset-0 z-50 flex flex-col bg-main animate-veil-in">
      <div className="drag-region flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="no-drag grid size-7 shrink-0 place-items-center rounded-lg bg-accent-50 text-accent-600">
          <Icon className="size-4" aria-hidden />
        </span>
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{p.title}</h2>
        <div className="no-drag flex shrink-0 items-center gap-1">
          {p.kind === 'html' && (
            <div className="mr-1 flex rounded-lg bg-hover p-0.5 text-[12px]">
              {tab('rendered', desktopCopy('排版', 'Layout'), FileText)}
              {tab('source', desktopCopy('源码', 'Source'), FileCode)}
            </div>
          )}
          {p.onSystemOpen && (
            <Button size="sm" variant="secondary" onClick={p.onSystemOpen}>
              <ExternalLink /> {p.kind === 'html' ? desktopCopy('浏览器打开', 'Open in browser') : desktopCopy('系统打开', 'Open')}
            </Button>
          )}
          <IconButton size="sm" label={desktopCopy('下载', 'Download')} onClick={p.onDownload}><Download /></IconButton>
          <IconButton size="sm" label={desktopCopy('退出全屏（Esc）', 'Exit full screen (Esc)')} onClick={p.onExit}><Minimize2 /></IconButton>
          <IconButton size="sm" label={desktopCopy('关闭', 'Close')} onClick={p.onClose}><X /></IconButton>
        </div>
      </div>
      <div className="min-h-0 flex-1 bg-surface">
        {p.loading ? (
          <div className="py-16 text-center text-[13px] text-ink-muted">{desktopCopy('加载中…', 'Loading…')}</div>
        ) : p.kind === 'pdf' ? (
          p.pdfUrl ? <iframe title={p.title} src={p.pdfUrl} className="size-full border-0" /> : null
        ) : mode === 'rendered' ? (
          <iframe title={p.title} sandbox="allow-scripts" srcDoc={p.content} className="size-full border-0 bg-white" />
        ) : (
          <pre className="size-full overflow-auto bg-sunken p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-ink">{p.content}</pre>
        )}
      </div>
    </div>,
    document.body
  )
}
