/**
 * GOXF #78 按内容搜索：`grep(path, query)` shared by the local folder and the SSH backend.
 * Only UTF-8 text files of at most 1 MiB; binary files, oversized files and the usual
 * build / dependency folders are skipped. At most 5 hits per file and 200 in total,
 * each with its line number and one line of context before and after (grep -n -C1 style).
 */

export const GREP_MAX_FILE_BYTES = 1024 * 1024
export const GREP_HITS_PER_FILE = 5
export const GREP_MAX_HITS = 200
export const GREP_MAX_FILES = 5000
export const GREP_TRUNCATED = '… (grep truncated at 200 matches)'
const LINE_LIMIT = 240

/** Folders grep and the file-name search never walk into. */
export const GREP_SKIPPED_DIRECTORIES = new Set([
  '.git', '.hg', '.svn', 'node_modules', 'dist', 'out', '.next', 'target', 'build', 'coverage',
  '.cache', '__pycache__', '.venv', 'venv', '.idea', '.gradle', 'vendor'
])

export interface GrepEntry {
  name: string
  directory: boolean
  file: boolean
  size: number
}

/** A directory tree addressed by workspace-relative POSIX paths ("." = root). The implementation confines paths. */
export interface GrepTree {
  list(rel: string): Promise<GrepEntry[]>
  /** Whole file bytes (caller already checked size ≤ GREP_MAX_FILE_BYTES); throw to skip. */
  read(rel: string): Promise<Buffer>
  /** What `rel` is, after the implementation's own confinement checks. */
  kind(rel: string): Promise<{ directory: boolean; file: boolean; size: number }>
}

export interface GrepHit {
  path: string
  line: number
  before?: string
  text: string
  after?: string
}

function clip(line: string): string {
  const t = line.replace(/\r$/, '')
  return t.length > LINE_LIMIT ? t.slice(0, LINE_LIMIT) + '…' : t
}

/** Decode a text file, or undefined when it looks binary or is not valid UTF-8. */
export function decodeText(buffer: Buffer): string | undefined {
  if (buffer.includes(0)) return undefined
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return undefined
  }
}

/** Hits for one file's text (case-insensitive literal match), capped per file. */
export function grepText(path: string, text: string, query: string, limit = GREP_HITS_PER_FILE): GrepHit[] {
  const needle = query.toLowerCase()
  if (!needle) return []
  const lines = text.split('\n')
  const hits: GrepHit[] = []
  for (let i = 0; i < lines.length && hits.length < limit; i++) {
    if (!lines[i]!.toLowerCase().includes(needle)) continue
    hits.push({
      path,
      line: i + 1,
      ...(i > 0 ? { before: clip(lines[i - 1]!) } : {}),
      text: clip(lines[i]!),
      ...(i + 1 < lines.length && !(i + 2 === lines.length && lines[i + 1] === '') ? { after: clip(lines[i + 1]!) } : {})
    })
  }
  return hits
}

export function formatGrepHits(hits: GrepHit[], truncated: boolean): string {
  if (!hits.length) return truncated ? GREP_TRUNCATED : 'No matches'
  const blocks = hits.map((h) => [
    ...(h.before !== undefined ? [`${h.path}-${h.line - 1}-${h.before}`] : []),
    `${h.path}:${h.line}:${h.text}`,
    ...(h.after !== undefined ? [`${h.path}-${h.line + 1}-${h.after}`] : [])
  ].join('\n'))
  return blocks.join('\n--\n') + (truncated ? '\n' + GREP_TRUNCATED : '')
}

const joinRel = (dir: string, name: string) => (dir === '.' || dir === '' ? name : `${dir}/${name}`)

/** Walk `start` (a file or directory) and format the hits for a member. */
export async function grepTree(tree: GrepTree, start: string, query: string): Promise<string> {
  const { hits, truncated } = await grepTreeHits(tree, start, query)
  return formatGrepHits(hits, truncated)
}

/** Walk `start` (a file or directory) and collect hits. */
export async function grepTreeHits(tree: GrepTree, start: string, query: string): Promise<{ hits: GrepHit[]; truncated: boolean }> {
  if (!query.trim()) throw new Error('Expected text for query')
  const hits: GrepHit[] = []
  let truncated = false
  let files = 0
  const visit = async (rel: string, size: number) => {
    if (size > GREP_MAX_FILE_BYTES) return
    files++
    let buffer: Buffer
    try {
      buffer = await tree.read(rel)
    } catch {
      return
    }
    const text = decodeText(buffer)
    if (text === undefined) return
    for (const hit of grepText(rel, text, query)) {
      if (hits.length >= GREP_MAX_HITS) {
        truncated = true
        return
      }
      hits.push(hit)
    }
  }
  const first = await tree.kind(start)
  if (first.file) {
    await visit(start, first.size)
    return { hits, truncated }
  }
  if (!first.directory) throw new Error('Select a file or folder inside the workspace')
  const queue = [start]
  while (queue.length && !truncated) {
    const dir = queue.shift()!
    let entries: GrepEntry[]
    try {
      entries = await tree.list(dir)
    } catch {
      continue
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (truncated) break
      const rel = joinRel(dir, entry.name)
      if (entry.directory) {
        if (!GREP_SKIPPED_DIRECTORIES.has(entry.name)) queue.push(rel)
        continue
      }
      if (!entry.file) continue
      if (files >= GREP_MAX_FILES) {
        truncated = true
        break
      }
      await visit(rel, entry.size)
    }
  }
  return { hits, truncated }
}
