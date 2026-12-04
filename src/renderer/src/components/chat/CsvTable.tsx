/** GOXF: CSV / TSV in the side pane as a table instead of raw text. */
const MAX_ROWS = 500

/** RFC 4180-ish: quoted fields, doubled quotes, newlines inside quotes. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      rows.push(row); row = []
      if (rows.length > MAX_ROWS) break
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.length > 1 || r[0] !== '')
}

export function CsvTable({ text, tsv }: { text: string; tsv: boolean }) {
  const rows = parseDelimited(text, tsv ? '\t' : ',')
  if (!rows.length) return null
  const [head, ...body] = rows
  const shown = body.slice(0, MAX_ROWS)
  return (
    <div className="overflow-auto rounded-2xl border border-line bg-surface shadow-soft">
      <table className="min-w-full border-collapse text-[12px] leading-5 text-ink">
        <thead className="sticky top-0 bg-sunken">
          <tr>{head!.map((h, i) => <th key={i} className="border-b border-line px-3 py-1.5 text-left font-semibold whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody>
          {shown.map((r, i) => (
            <tr key={i} className="even:bg-hover">
              {head!.map((_, j) => <td key={j} className="border-b border-line px-3 py-1 whitespace-nowrap tabular-nums">{r[j] ?? ''}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {body.length >= MAX_ROWS && (
        <p className="px-3 py-2 text-[12px] text-ink-muted">只显示前 {MAX_ROWS} 行，完整内容请下载或用系统打开。</p>
      )}
    </div>
  )
}
