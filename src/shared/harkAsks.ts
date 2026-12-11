/** GOXF: Hark's pending user-input requests ("asks": a code, a sign-in, a card, an approval) for the native chat. */
export type HarkAskKind = 'code' | 'credential' | 'confirm'

export interface HarkAskView {
  id: string
  dispatchId?: string
  requestId?: string
  kind: HarkAskKind
  prompt: string
  domain?: string
  /** Set when the ask is a site sign-in BotArk can fill natively (POST /secrets, then tool-response {secretId}). */
  login?: { scope: string; label: string; fields: string[] }
  /** Set when the ask wants one key / token (saved to the Hark vault as an api_key, then its id handed to the tool). */
  secret?: { scope: string; label: string; placeholder?: string; type?: string; field?: string }
  /** Hark's own line under the title (where to find the value). */
  hint?: string
  /** GOXF 2026-12-07: a card ask (secure_screen secret.type card): the form's own inputs, saved to the Hark vault, then its id handed over. */
  card?: { scope: string; label: string; type: string; fields: { id: string; label: string; secret: boolean; url?: boolean }[]
    /** GOXF 2026-12-10: any other secure_screen form (e.g. sign_in_link): same inputs, submit button says 提交. */
    generic?: boolean }
  /** secure_screen one-time code: saved to the vault like a login (type one_time_code), then its id handed over. */
  codeSecret?: { scope: string }
}

interface RawAsk {
  id: string
  dispatchId?: string
  requestId?: string
  displayHint?: string
  prompt?: string
  domain?: string
  status: string
  raw?: Record<string, unknown>
}

const DONE = /^(answered|resolved|completed|done|cancel+ed|expired|closed|submitted|dismissed|failed)$/i

export function askKind(hint = '', prompt = ''): HarkAskKind {
  const s = `${hint} ${prompt}`
  if (/\b(otp|2fa|mfa|totp|one[-_ ]?time|verification[-_ ]?code|code)\b|验证码|動態碼|两步验证/i.test(s)) return 'code'
  if (/password|passkey|login|sign[-_ ]?in|credential|card|payment|secret|api[-_ ]?key|token|vault|登录|密码|卡号|密钥|钥匙|令牌|口令/i.test(s)) return 'credential'
  return 'confirm'
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})

/** Hark's secure_screen asks (2026-11-26) carry the form in request.screen: components + secret {scope, type}. */
function screenOf(a: RawAsk): { secret: Record<string, unknown>; inputs: string[]; site: string } {
  const req = obj(a.raw?.['request'] ?? a.raw?.['userInputRequest'] ?? a.raw)
  const screen = obj(req['screen'])
  const comps = Array.isArray(screen['components']) ? (screen['components'] as unknown[]).map(obj) : []
  const inputs = comps.filter((c) => /input/i.test(str(c['type']))).map((c) => str(c['id'])).filter((n) => /^[\w.-]{1,40}$/.test(n))
  return { secret: obj(screen['secret']), inputs, site: str(req['site']) }
}

/** A sign-in ask Hark's web app answers with a login secret: type login, scope = the site, fields username + password. */
export function loginSpec(a: RawAsk, kind: HarkAskKind): HarkAskView['login'] {
  if (kind !== 'credential') return undefined
  const sc = screenOf(a)
  if (str(sc.secret['type'])) {
    if (str(sc.secret['type']) !== 'login') return undefined
    const scope = str(sc.secret['scope']) || sc.site || a.domain || ''
    if (!scope) return undefined
    return { scope, label: str(sc.secret['site_name']) || 'Login', fields: sc.inputs.length ? sc.inputs : ['username', 'password'] }
  }
  const raw = a.raw ?? {}
  const req = ((raw['request'] ?? raw['userInputRequest'] ?? raw) || {}) as Record<string, unknown>
  const type = `${str(req['secretType'])} ${str(req['type'])} ${str(req['kind'])} ${a.displayHint ?? ''}`.toLowerCase()
  if (/card|payment|api[-_ ]?key|token|cvv|cvc/.test(type)) return undefined
  if (/card|卡号|payment|api[-_ ]?key|密钥|钥匙|token|令牌|口令/i.test(a.prompt ?? '')) return undefined
  const scope = str(req['scope']) || str(req['secretScope']) || a.domain || ''
  if (!scope) return undefined
  const rawFields = Array.isArray(req['fields']) ? (req['fields'] as unknown[]) : []
  const names = rawFields.map((f) => (typeof f === 'string' ? f : str((f as Record<string, unknown>)?.['name'])))
    .filter((n) => /^[\w.-]{1,40}$/.test(n))
  const fields = names.length ? names : ['username', 'password']
  return { scope, label: str(req['label']) || 'Login', fields }
}

/** A key or token ask: one hidden field. A card stays on the web form. */
export function secretSpec(a: RawAsk, kind: HarkAskKind): HarkAskView['secret'] {
  if (kind !== 'credential') return undefined
  const sc = screenOf(a)
  const screenType = str(sc.secret['type'])
  if (screenType) {
    // GOXF 2026-11-30: secure_screen key asks (secret.type api_key …) get the same one-field form as the old shape.
    if (/login|one_time_code|card|payment|cvv|cvc/i.test(screenType) || !/api[-_ ]?key|token|secret|key/i.test(screenType)) return undefined
    const input = screenComponents(a).find((c) => /input/i.test(str(c['type'])))
    const placeholder = input ? str(input['placeholder']) || str(input['label']) || undefined : undefined
    // GOXF 2026-12-04: POST /secrets wants the form's own field id (Hark's api_key form uses "value"), not a guessed name.
    const field = input ? str(input['id']) : ''
    return {
      scope: str(sc.secret['scope']) || sc.site || a.domain || '',
      label: str(sc.secret['label']) || str(sc.secret['name']) || a.prompt || 'API key',
      type: screenType,
      ...(placeholder ? { placeholder } : {}),
      ...(/^[\w.-]{1,40}$/.test(field) ? { field } : {})
    }
  }
  const req = ((a.raw?.['request'] ?? a.raw?.['userInputRequest'] ?? a.raw) || {}) as Record<string, unknown>
  const s = `${str(req['secretType'])} ${str(req['type'])} ${a.displayHint ?? ''} ${a.prompt ?? ''}`
  if (/card|payment|卡号|cvv|cvc/i.test(s) || !/api[-_ ]?key|token|secret|密钥|钥匙|令牌|口令/i.test(s)) return undefined
  return { scope: str(req['scope']) || str(req['secretScope']) || a.domain || '', label: str(req['label']) || a.prompt || 'API key' }
}

/**
 * A card ask: every input of Hark's own card form (ids are the field names POST /secrets takes), never guessed.
 * GOXF 2026-12-10: any other secure_screen secret type with inputs (sign_in_link: one url field "link") gets the
 * same form instead of only 「在网页里填」; login, one-time codes and keys keep their own forms.
 */
export function cardSpec(a: RawAsk, kind: HarkAskKind): HarkAskView['card'] {
  if (kind !== 'credential') return undefined
  const sc = screenOf(a)
  const type = str(sc.secret['type'])
  const isCard = /card|payment/i.test(type)
  if (!type || (!isCard && (/^(login|one_time_code)$/i.test(type) || secretSpec(a, kind)))) return undefined
  const fields = screenComponents(a)
    .filter((c) => /input/i.test(str(c['type'])) && /^[\w.-]{1,40}$/.test(str(c['id'])))
    .map((c) => {
      const id = str(c['id'])
      const placeholder = str(c['placeholder'])
      // a url field's placeholder is just "https://"; its label names it
      const isUrl = /url/i.test(`${str(c['input_type'])} ${str(c['input_mode'])}`)
      const label = (isCard ? placeholder || str(c['label']) : (isUrl ? '' : placeholder) || str(c['label']) || placeholder) || id
      return { id, label, secret: c['secret'] === true || /cvv|cvc|security/i.test(id), ...(isUrl ? { url: true } : {}) }
    })
  if (!fields.length) return undefined
  return {
    scope: str(sc.secret['scope']) || sc.site || a.domain || '',
    label: str(sc.secret['label']) || str(sc.secret['name']) || a.prompt || (isCard ? 'Card' : type),
    type, fields, ...(isCard ? {} : { generic: true })
  }
}

function screenComponents(a: RawAsk): Record<string, unknown>[] {
  const req = obj(a.raw?.['request'] ?? a.raw?.['userInputRequest'] ?? a.raw)
  const screen = obj(req['screen'])
  return Array.isArray(screen['components']) ? (screen['components'] as unknown[]).map(obj) : []
}

function askHint(a: RawAsk): string | undefined {
  const req = ((a.raw?.['request'] ?? a.raw?.['userInputRequest'] ?? a.raw) || {}) as Record<string, unknown>
  const screen = obj(req['screen'])
  // GOXF 2026-11-30: secure_screen puts the line under the title in a text-like component (instructions, text, markdown…)
  // or on the screen itself; inputs and buttons are not hints.
  const text = screenComponents(a).find((c) => /instruction|text|markdown|paragraph|description|body|note|help/i.test(str(c['type']))
    && !/input|button|submit/i.test(str(c['type'])))
  const fromText = text ? str(text['text']) || str(text['content']) || str(text['markdown']) || str(text['value']) : ''
  const h = str(req['description']) || fromText || str(screen['description']) || str(screen['subtitle']) || str(screen['body'])
    || str(req['instructions']) || str(req['helpText']) || str(req['body'])
  return h && h !== a.prompt ? h.slice(0, 300) : undefined
}

const askedAt = (a: RawAsk): number => {
  const req = obj(a.raw?.['request'] ?? a.raw?.['userInputRequest'])
  return Number(req['askedAt'] ?? a.raw?.['at'] ?? a.raw?.['updatedAt'] ?? 0) || 0
}

/**
 * Asks Hark still waits on. GOXF 2026-11-26: a browser waits on one input at a time, so an older ask of the same
 * dispatch is stale (Hark answers it with "input request is unavailable or already answered differently"), and an
 * ask whose request is gone (no prompt, no form) has nothing left to answer; both are dropped.
 */
export function pendingHarkAsks(asks: RawAsk[] | undefined): HarkAskView[] {
  const open = (asks ?? []).filter((a) => !DONE.test(a.status) &&
    (a.prompt || a.displayHint || Object.keys(screenOf(a).secret).length > 0))
  const newest = new Map<string, RawAsk>()
  for (const a of open) {
    if (!a.dispatchId) continue
    const cur = newest.get(a.dispatchId)
    if (!cur || askedAt(a) >= askedAt(cur)) newest.set(a.dispatchId, a)
  }
  return open.filter((a) => !a.dispatchId || newest.get(a.dispatchId) === a).map((a) => {
    const sc = screenOf(a)
    const secretType = str(sc.secret['type'])
    const kind: HarkAskKind = secretType === 'one_time_code' ? 'code' : secretType ? 'credential' : askKind(a.displayHint, a.prompt)
    return {
      id: a.id,
      dispatchId: a.dispatchId,
      requestId: a.requestId,
      kind,
      prompt: (a.prompt || a.displayHint || 'Hark 需要你确认').slice(0, 200),
      domain: a.domain || sc.site || undefined,
      login: loginSpec(a, kind),
      secret: secretSpec(a, kind),
      card: cardSpec(a, kind),
      hint: askHint(a),
      codeSecret: secretType === 'one_time_code' ? { scope: str(sc.secret['scope']) || sc.site || a.domain || '' } : undefined
    }
  })
}
