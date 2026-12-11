import { describe, expect, it } from 'vitest'
import { askKind, pendingHarkAsks } from './harkAsks'
import { downloadFileName, downloadPercent, formatDownloadSize } from './goxfDownload'

it('classifies Hark asks', () => {
  expect(askKind('code_form', 'Enter the verification code')).toBe('code')
  expect(askKind('', '输入你的 GitHub 验证码')).toBe('code')
  expect(askKind('login_form', 'Sign in to GitHub')).toBe('credential')
  expect(askKind('', 'Approve the purchase?')).toBe('confirm')
})

it('keeps only pending asks', () => {
  const out = pendingHarkAsks([
    { id: 'a', status: 'pending', prompt: 'Enter the verification code' },
    { id: 'b', status: 'answered', prompt: 'x' }
  ])
  expect(out.map((a) => [a.id, a.kind])).toEqual([['a', 'code']])
})

it('formats download progress', () => {
  expect(formatDownloadSize(61_000_000, 155_635_299)).toBe('58.2 MB / 148 MB')
  expect(downloadPercent(50, 200)).toBe(25)
  expect(downloadPercent(5, 0)).toBeNull()
  expect(downloadFileName('https://x.com/a/BotArk%20v1.zip?y=1')).toBe('BotArk v1.zip')
  expect(downloadFileName('https://x.com/', '../a:b.zip')).toBe('_a_b.zip')
})

it('builds a native login form only for site sign-ins', () => {
  const [a, b, c] = pendingHarkAsks([
    { id: 'a', status: 'pending', prompt: 'Sign in to Ciyundata', domain: 'ciyundata.com' },
    { id: 'b', status: 'pending', prompt: 'Add a payment card', domain: 'shop.com' },
    { id: 'c', status: 'pending', displayHint: 'login_form', prompt: 'Log in', raw: { request: { scope: 'x.com', fields: [{ name: 'email' }, { name: 'password' }] } } }
  ])
  expect(a!.login).toEqual({ scope: 'ciyundata.com', label: 'Login', fields: ['username', 'password'] })
  expect(b!.login).toBeUndefined()
  expect(c!.login).toEqual({ scope: 'x.com', label: 'Login', fields: ['email', 'password'] })
})

describe('GOXF: 令牌 asks', () => {
  it('a Chinese token ask is a one-field secret, not an approval or a login', () => {
    const [ask] = pendingHarkAsks([{ id: 'a', requestId: 'r', prompt: 'bridge-dev 令牌（haisiku.com）', domain: 'haisiku.com', status: 'pending',
      raw: { request: { description: '填 keyless-url.txt 里 /mcp/ 后面那一段' } } }])
    expect(ask!.kind).toBe('credential')
    expect(ask!.secret).toEqual({ scope: 'haisiku.com', label: 'bridge-dev 令牌（haisiku.com）' })
    expect(ask!.login).toBeUndefined()
    expect(ask!.hint).toBe('填 keyless-url.txt 里 /mcp/ 后面那一段')
  })
})

describe('GOXF: secure_screen key asks (2026-11-30)', () => {
  const screenAsk = (secret: Record<string, unknown>, components: unknown[]) => ({
    id: 'k', requestId: 'r', dispatchId: 'd', status: 'pending', prompt: 'bridge-dev 钥匙（40 位）',
    raw: { request: { site: 'bridge-dev.example.com', screen: { secret, components } } }
  })

  it('an api_key screen gets the inline one-field form, its hint and its field label', () => {
    const [ask] = pendingHarkAsks([screenAsk({ type: 'api_key', scope: 'bridge-dev.example.com' }, [
      { type: 'text', text: '只填链接 /mcp/ 后面那 40 位' },
      { type: 'text_input', id: 'value', label: 'API Key', secret: true }
    ])])
    expect(ask!.kind).toBe('credential')
    // Real shape (user's frame log 2026-12-04): POST /secrets rejects any field but the form's own id "value".
    expect(ask!.secret).toEqual({ scope: 'bridge-dev.example.com', label: 'bridge-dev 钥匙（40 位）', placeholder: 'API Key', type: 'api_key', field: 'value' })
    expect(ask!.login).toBeUndefined()
    expect(ask!.hint).toBe('只填链接 /mcp/ 后面那 40 位')
  })

  it('scope falls back to the site; instructions still work as the hint', () => {
    const [ask] = pendingHarkAsks([screenAsk({ type: 'api_key' }, [{ type: 'instructions', text: '看说明' }])])
    expect(ask!.secret!.scope).toBe('bridge-dev.example.com')
    expect(ask!.hint).toBe('看说明')
  })

  it('login, code and card screens get no key field', () => {
    for (const type of ['login', 'one_time_code', 'card']) {
      const [ask] = pendingHarkAsks([screenAsk({ type }, [{ type: 'input', id: 'x' }])])
      expect(ask!.secret).toBeUndefined()
    }
  })

  it('a card screen gets its own fields, in order, cvv hidden (2026-12-07)', () => {
    const [ask] = pendingHarkAsks([screenAsk({ type: 'card', scope: 'oracle.com', label: '甲骨文绑定用卡' }, [
      { type: 'text', text: '绑卡时会预授权' },
      { type: 'text_input', id: 'name', placeholder: '全名' },
      { type: 'text_input', id: 'number', placeholder: '卡号' },
      { type: 'text_input', id: 'expiry', placeholder: '有效期 MM/YY' },
      { type: 'text_input', id: 'cvv', placeholder: 'CVV' },
      { type: 'text_input', id: 'zip', placeholder: '邮政编码' },
      { type: 'button', id: 'submit' }
    ])])
    expect(ask!.card).toEqual({ scope: 'oracle.com', label: '甲骨文绑定用卡', type: 'card', fields: [
      { id: 'name', label: '全名', secret: false }, { id: 'number', label: '卡号', secret: false },
      { id: 'expiry', label: '有效期 MM/YY', secret: false }, { id: 'cvv', label: 'CVV', secret: true },
      { id: 'zip', label: '邮政编码', secret: false }
    ] })
    expect(ask!.secret).toBeUndefined()
    expect(ask!.login).toBeUndefined()
    expect(ask!.hint).toBe('绑卡时会预授权')
  })

  it('a sign-in link screen gets its own input instead of only the web form (2026-12-10)', () => {
    const [ask] = pendingHarkAsks([screenAsk({ type: 'sign_in_link', scope: 'ola.cv' }, [
      { type: 'instructions', text: 'Copy the sign-in link from the email without opening it.' },
      { type: 'text_input', id: 'link', label: 'Sign-in link', placeholder: 'https://', input_type: 'url', input_mode: 'url' }
    ])])
    expect(ask!.card).toEqual({ scope: 'ola.cv', label: expect.any(String), type: 'sign_in_link', generic: true,
      fields: [{ id: 'link', label: 'Sign-in link', secret: false, url: true }] })
    expect(ask!.secret).toBeUndefined()
    expect(ask!.login).toBeUndefined()
    expect(ask!.hint).toBe('Copy the sign-in link from the email without opening it.')
  })

  it('a card screen with no inputs, or a key screen, gets no card form', () => {
    expect(pendingHarkAsks([screenAsk({ type: 'card' }, [{ type: 'text', text: 'x' }])])[0]!.card).toBeUndefined()
    expect(pendingHarkAsks([screenAsk({ type: 'api_key' }, [{ type: 'input', id: 'value' }])])[0]!.card).toBeUndefined()
  })

  it('a legacy 钥匙 ask is a key, not an approval', () => {
    const [ask] = pendingHarkAsks([{ id: 'a', requestId: 'r', prompt: 'bridge-prod 钥匙', domain: 'example.com', status: 'pending' }])
    expect(ask!.kind).toBe('credential')
    expect(ask!.secret).toEqual({ scope: 'example.com', label: 'bridge-prod 钥匙' })
    expect(ask!.login).toBeUndefined()
  })
})
