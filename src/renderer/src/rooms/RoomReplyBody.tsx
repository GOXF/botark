import { useState } from 'react'
import { FileText, Maximize2 } from 'lucide-react'
import { MarkdownText } from '@/components/chat/MarkdownText'
import type { NativeDocumentTarget } from '@/components/chat/NativeDocumentDialog'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { splitLongReply } from '@/lib/replySplit'
import { ARTICLE_PREVIEW_CHARS, replyTitle } from './roomReading'

type OpenDoc = (target: Partial<NativeDocumentTarget> & { title: string }) => void

export function articleTarget(text: string, title = replyTitle(text)) {
  return {
    title: title ?? desktopCopy('文章 / 报告文档', 'Articles / Report Documents'),
    markdown: text,
    mimeType: 'text/markdown'
  }
}

/**
 * GOXF 阅读体验: a member's reply text. Short replies are a bubble; long or
 * structured ones fold into an article card (展开全文 / 右侧阅读), like MessageBubble.
 * A short opening before the long part stays a bubble above the card.
 */
export function RoomReplyBody({ text, onOpenDoc }: { text: string; onOpenDoc: OpenDoc }) {
  useDesktopLocale()
  const [expanded, setExpanded] = useState(false)
  const openFile = (path: string, label: string) => onOpenDoc({ title: label || path.split('/').pop() || 'Document', path })

  const bubble = (body: string) => (
    <div className="rounded-2xl bg-bubble px-4 py-3 text-[14px] leading-[22px] text-ink">
      <MarkdownText text={body} onFileLinkClick={openFile} />
    </div>
  )
  const split = splitLongReply(text)
  if (!split) return bubble(text)

  const article = articleTarget(split.article, split.title)
  const length = split.article.length
  const folds = length > ARTICLE_PREVIEW_CHARS
  const folded = folds && !expanded
  const read = () => onOpenDoc(article)
  const card = (
    <div className="w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-sunken/40 px-4 py-2.5">
        <button type="button" onClick={read} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-50 text-accent-600">
            <FileText className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-ink">{article.title}</span>
            <span className="block truncate text-[11px] text-ink-muted">
              {desktopCopy('{0} 字 · 可在右侧阅读', '{0} characters · Read in the side panel', [String(length)])}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          {folds && (
            <Button size="sm" variant="ghost" onClick={() => setExpanded((v) => !v)}>
              {expanded ? desktopCopy('收起', 'Collapse') : desktopCopy('展开全文', 'Expand full text')}
            </Button>
          )}
          <Button size="sm" onClick={read}>
            <Maximize2 aria-hidden /> {desktopCopy('右侧阅读', 'Read in side panel')}
          </Button>
        </div>
      </div>
      <div className={cn('relative px-5 py-4 text-[14px] leading-[1.68] text-ink', folded && 'max-h-[340px] overflow-hidden')}>
        <MarkdownText text={split.body} onFileLinkClick={openFile} />
        {folded && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-surface via-surface/85 to-transparent" />
        )}
      </div>
      {folded && (
        <div className="flex items-center justify-between border-t border-line/70 bg-sunken/25 px-4 py-1.5 text-[12px] text-ink-secondary">
          <button type="button" onClick={() => setExpanded(true)} className="font-medium hover:text-ink">
            {desktopCopy('展开完整长文（共 {0} 字）', 'Expand full text ({0} characters)', [String(length)])}
          </button>
          <button type="button" onClick={read} className="font-medium text-accent-700 hover:underline dark:text-accent-400">
            {desktopCopy('在右侧打开 →', 'Open in side panel →')}
          </button>
        </div>
      )}
    </div>
  )
  if (!split.lead) return card
  return (
    <div className="flex w-full flex-col gap-1.5">
      {bubble(split.lead)}
      {card}
    </div>
  )
}
