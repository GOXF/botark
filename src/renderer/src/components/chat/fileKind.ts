/**
 * GOXF: what a chat file is, so its card can say so and offer the right action.
 *  - html / pdf: full-screen viewer + open with the system (browser / PDF app).
 *  - markdown / text: read in the side pane.
 *  - office / archive / other: no in-app preview; open with the system or download.
 */
export type FileKind = 'html' | 'pdf' | 'markdown' | 'text' | 'office' | 'archive' | 'other'

export interface FileKindInfo {
  kind: FileKind
  /** Short Chinese label shown under the file name. */
  label: string
  /** The in-app viewer can render it. */
  previewable: boolean
  /** Worth a full-screen view (wide content). */
  fullscreen: boolean
}

const TEXT_EXT = /\.(txt|log|csv|tsv|json|ya?ml|toml|ini|xml|js|mjs|cjs|ts|tsx|jsx|py|go|rs|java|kt|c|h|cpp|cs|rb|php|sh|ps1|sql|css|scss|svg)$/i
const OFFICE_EXT = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf|pages|numbers|key)$/i
const ARCHIVE_EXT = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|zst)$/i

export function fileKind(name: string, mimeType?: string): FileKindInfo {
  const n = (name || '').toLowerCase().replace(/[?#].*$/, '')
  const mime = (mimeType || '').split(';')[0]!.trim().toLowerCase()
  if (mime.includes('html') || /\.html?$/.test(n)) return { kind: 'html', label: '网页', previewable: true, fullscreen: true }
  if (mime === 'application/pdf' || n.endsWith('.pdf')) return { kind: 'pdf', label: 'PDF', previewable: true, fullscreen: true }
  if (mime.includes('markdown') || /\.(md|markdown)$/.test(n)) return { kind: 'markdown', label: 'Markdown', previewable: true, fullscreen: false }
  if (OFFICE_EXT.test(n) || /officedocument|msword|ms-excel|ms-powerpoint|opendocument/.test(mime)) {
    return { kind: 'office', label: '文档 · 不支持预览', previewable: false, fullscreen: false }
  }
  if (ARCHIVE_EXT.test(n) || /zip|x-7z|x-rar|x-tar|gzip/.test(mime)) {
    return { kind: 'archive', label: '压缩包 · 不支持预览', previewable: false, fullscreen: false }
  }
  if (TEXT_EXT.test(n) || mime.startsWith('text/') || /json|xml|yaml|javascript/.test(mime)) {
    const ext = /\.([a-z0-9]+)$/.exec(n)?.[1]
    return { kind: 'text', label: ext ? ext.toUpperCase() : '文本', previewable: true, fullscreen: false }
  }
  return { kind: 'other', label: '文件 · 不支持预览', previewable: false, fullscreen: false }
}
