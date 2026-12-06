/** GOXF 2026-12-04: Hark's web app asks GET /secrets/screen?type=…&scope=… for a secret's form; its input ids are the
 *  field names POST /secrets accepts (api_key → "value"). Used when an ask did not carry its own form. */
type Rpc = (req: { accountId: string; op: 'call'; method: 'GET'; path: string }) => Promise<{ ok: boolean; data?: unknown }>

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export function inputIdFromScreen(data: unknown): string | undefined {
  const d = obj(data)
  const screen = obj(d['screen'] ?? d['data'] ?? d)
  const comps = Array.isArray(screen['components']) ? (screen['components'] as unknown[]).map(obj) : []
  const id = comps.find((c) => /input/i.test(String(c['type'] ?? '')))?.['id']
  return typeof id === 'string' && /^[\w.-]{1,40}$/.test(id) ? id : undefined
}

export async function secretFieldFromSchema(rpc: Rpc, accountId: string, type: string, scope?: string): Promise<string> {
  const q = new URLSearchParams({ type })
  if (scope) q.set('scope', scope)
  const res = await rpc({ accountId, op: 'call', method: 'GET', path: `/secrets/screen?${q.toString()}` }).catch(() => null)
  return (res?.ok ? inputIdFromScreen(res.data) : undefined) ?? 'value'
}
