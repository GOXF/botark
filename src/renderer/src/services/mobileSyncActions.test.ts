import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { adapterRegistry } from '@adapters/registry'
import type { PlatformAdapter } from '@adapters/types'
import type { Bot, ChatMessage } from '@/types'
import { useBotStore } from '@/store/botStore'
import { IGNORE_NOTE, useRecall } from '@/components/chat/goxfRecall'
import { askBefore, mobileMessageExtras, queueFromMobile, recallFromMobile, resendFromMobile } from './mobileSyncActions'

// GOXF #92: phone quote reply, 再发一次 and 撤回 on the desktop store.

const accountId = 'acc'
const bot = { id: 'b1', platformId: 'hermes', name: 'Fixture', activeAccountId: accountId, accountIds: [accountId], createdAt: 1 } as unknown as Bot
const msg = (id: string, role: 'user' | 'bot', text: string, extra: Partial<ChatMessage> = {}): ChatMessage =>
  ({ id, botId: 'b1', accountId, role, text, createdAt: Date.now() - 60_000 + Number(id.replace(/\D/g, '') || 0), ...extra }) as ChatMessage

const sent: Array<{ text: string; replyQuote?: string }> = []

beforeEach(() => {
  sent.length = 0
  vi.stubGlobal('window', { dispatchEvent: vi.fn() })
  const adapter = {
    id: 'hermes',
    sendMessage: vi.fn(async (input: { text: string; replyQuote?: string }) => {
      sent.push({ text: input.text, replyQuote: input.replyQuote })
      return { ok: true }
    })
  } as unknown as PlatformAdapter
  vi.spyOn(adapterRegistry, 'has').mockReturnValue(true)
  vi.spyOn(adapterRegistry, 'get').mockReturnValue(adapter)
  useRecall.setState({ recalled: {}, pending: {} })
  useBotStore.setState({
    bots: [bot],
    accounts: { [accountId]: { id: accountId, platformId: 'hermes', status: 'online', handle: '', displayName: 'Fixture' } },
    messages: {
      b1: [
        msg('m1', 'user', '用 Gemini 查下数据来源', { delivery: 'sent' }),
        msg('m2', 'bot', '数据来源有三处'),
        msg('m3', 'user', '发送失败的', { delivery: 'failed' }),
        msg('m4', 'bot', '回答失败的那条')
      ]
    },
    replyingTo: {}
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const list = () => useBotStore.getState().messages['b1'] ?? []

describe('queueFromMobile', () => {
  it('stores the quote, shows it on the desktop bubble, and sends `> 引文` to the bot', async () => {
    const res = queueFromMobile({ botId: 'b1', text: '前两处的链接', clientMessageId: 'c1', replyToId: 'grok_u_m2', replyQuote: '数据来源有三处' })
    expect(res).toEqual({ ok: true, messageId: 'c1' })
    expect(list().at(-1)).toMatchObject({ id: 'c1', text: '前两处的链接', replyToId: 'm2', replyQuote: '数据来源有三处' })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]!.text).toBe('> 数据来源有三处\n\n前两处的链接')
  })

  it('leaves an older phone (no quote) and the desktop composer quote alone', () => {
    useBotStore.setState({ replyingTo: { b1: { messageId: 'm1', entryId: 'm1', quote: '桌面引用', role: 'user' } } })
    queueFromMobile({ botId: 'b1', text: '普通消息', clientMessageId: 'c2' })
    expect(list().at(-1)?.replyQuote).toBeUndefined()
    expect(useBotStore.getState().replyingTo['b1']?.quote).toBe('桌面引用')
  })

  it('prefixes IGNORE_NOTE once after a recall, and a repeated command still matches', () => {
    useRecall.setState({ pending: { b1: true } })
    expect(queueFromMobile({ botId: 'b1', text: '改好的', clientMessageId: 'c3' }).ok).toBe(true)
    expect(list().at(-1)?.text).toBe(`${IGNORE_NOTE}\n改好的`)
    expect(useRecall.getState().pending['b1']).toBeUndefined()
    expect(queueFromMobile({ botId: 'b1', text: '改好的', clientMessageId: 'c3' })).toEqual({ ok: true, messageId: 'c3' })
    expect(queueFromMobile({ botId: 'b1', text: '下一条', clientMessageId: 'c4' }).ok).toBe(true)
    expect(list().at(-1)?.text).toBe('下一条')
  })
})

describe('resendFromMobile', () => {
  it('on a bot reply re-sends the ask it answered, as a new message', () => {
    expect(askBefore(list(), 'm2')?.id).toBe('m1')
    const res = resendFromMobile('b1', 'm2')
    expect(res?.ok).toBe(true)
    const last = list().at(-1)!
    expect(last.id).not.toBe('m1')
    expect(last).toMatchObject({ role: 'user', text: '用 Gemini 查下数据来源' })
  })

  it('retries a failed message in place (no duplicate bubble)', () => {
    const retry = vi.fn(async () => undefined)
    useBotStore.setState({ retryMessage: retry })
    expect(resendFromMobile('b1', 'm4')).toEqual({ ok: true, messageId: 'm3' })
    expect(retry).toHaveBeenCalledWith('b1', 'm3')
    expect(list()).toHaveLength(4)
  })

  it('refuses when the files are no longer on this computer', () => {
    useBotStore.setState({ messages: { b1: [msg('m1', 'user', '看附件', { delivery: 'sent', attachments: [{ id: 'a', name: 'x.pdf', size: 1, mimeType: 'application/pdf' }] })] } })
    expect(resendFromMobile('b1', 'm1')).toMatchObject({ ok: false, status: 409 })
  })
})

describe('recallFromMobile', () => {
  it('recalls only the user own message and marks it in the phone snapshot', () => {
    expect(recallFromMobile('b1', 'm2')).toBe(false)
    expect(recallFromMobile('b1', 'm1')).toBe(true)
    expect(useRecall.getState().pending['b1']).toBe(true)
    const m1 = list().find((m) => m.id === 'm1')!
    expect(mobileMessageExtras(m1)).toMatchObject({ recalled: true, text: '用 Gemini 查下数据来源' })
    expect(mobileMessageExtras(list().find((m) => m.id === 'm2')!).recalled).toBeUndefined()
    // a bot reply right after a recalled ask now answers the previous visible one
    expect(askBefore(list(), 'm2')).toBeUndefined()
  })

  it('strips IGNORE_NOTE from the text phones show', () => {
    expect(mobileMessageExtras(msg('m9', 'user', `${IGNORE_NOTE}\n你好`)).text).toBe('你好')
  })
})
