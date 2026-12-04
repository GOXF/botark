import { isBlockedOpenName } from '@shared/goxfOpenFile'

/**
 * GOXF: what a chat file is, so its card can say so and offer the right action.
 *  - html / pdf: full-screen viewer + open with the system (browser / PDF app).
 *  - markdown / table / text: read in the side pane (CSV/TSV as a table).
 *  - office / archive / other: no in-app preview; open with the system or download.
 *  - program: download only, never opened from a chat.
 */
export type FileKind = 'html' | 'pdf' | 'markdown' | 'table' | 'text' | 'office' | 'archive' | 'program' | 'other'

export interface FileKindInfo {
  kind: FileKind
  /** Short Chinese label shown under the file name. */
  label: string
  /** The in-app viewer can render it. */
  previewable: boolean
  /** Worth a full-screen view (wide content). */
  fullscreen: boolean
  /** Can be handed to the system to open (runnable files can't). */
  systemOpen: boolean
}

const TEXT_EXT = /\.(txt|text|log|json|jsonl|ndjson|ipynb|ya?ml|toml|ini|cfg|conf|xml|js|mjs|cjs|ts|tsx|jsx|vue|svelte|py|go|rs|java|kt|swift|lua|r|c|h|cpp|hpp|cs|rb|php|sh|bash|ps1|bat|sql|css|scss|less|svg|tex|srt|vtt|diff|patch|rst|adoc)$/i
const TABLE_EXT = /\.(csv|tsv)$/i
const PROGRAM_EXT = /\.(exe|msi|msp|com|scr|cmd|vbs|jar|apk|dmg|pkg|deb|rpm|appimage|lnk|reg|hta)$/i
const OFFICE_EXT = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf|pages|numbers|key)$/i
const ARCHIVE_EXT = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|zst|iso)$/i

function officeLabel(n: string): string {
  if (/\.(xlsx?|ods|numbers)$/.test(n)) return '表格 · 不支持预览'
  if (/\.(pptx?|odp|key)$/.test(n)) return '演示文稿 · 不支持预览'
  return '文档 · 不支持预览'
}

export function fileKind(name: string, mimeType?: string): FileKindInfo {
  const n = (name || '').toLowerCase().replace(/[?#].*$/, '')
  const mime = (mimeType || '').split(';')[0]!.trim().toLowerCase()
  const card = (kind: FileKind, label: string, previewable: boolean, fullscreen = false, systemOpen = true): FileKindInfo =>
    ({ kind, label, previewable, fullscreen, systemOpen })
  if (mime.includes('html') || /\.html?$/.test(n)) return card('html', '网页', true, true)
  if (/^application\/(x-)?pdf$/.test(mime) || n.endsWith('.pdf')) return card('pdf', 'PDF', true, true)
  if (mime.includes('markdown') || /\.(md|markdown|mdx)$/.test(n)) return card('markdown', 'Markdown', true)
  if (TABLE_EXT.test(n) || mime === 'text/csv' || mime === 'text/tab-separated-values') {
    return card('table', n.endsWith('.tsv') ? '表格 · TSV' : '表格 · CSV', true)
  }
  if (PROGRAM_EXT.test(n) || /x-msdownload|x-msi|vnd\.android\.package/.test(mime)) {
    return card('program', '程序 · 仅可下载', false, false, false)
  }
  if (OFFICE_EXT.test(n) || /officedocument|msword|ms-excel|ms-powerpoint|opendocument/.test(mime)) {
    return card('office', officeLabel(n), false)
  }
  if (ARCHIVE_EXT.test(n) || /zip|x-7z|x-rar|x-tar|gzip/.test(mime)) return card('archive', '压缩包 · 不支持预览', false)
  if (TEXT_EXT.test(n) || mime.startsWith('text/') || /json|xml|yaml|javascript/.test(mime)) {
    const ext = /\.([a-z0-9]+)$/.exec(n)?.[1]
    // Scripts read fine in the pane, but the system would run them, so no system open.
    return card('text', ext ? `${ext.toUpperCase()} · 文本` : '文本', true, false, !isBlockedOpenName(n))
  }
  return card('other', '文件 · 不支持预览', false)
}
