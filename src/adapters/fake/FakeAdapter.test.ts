import { describe, expect, it } from 'vitest'
import type { IncomingMessage } from '../types'
import { FAKE_SCRIPT_KEY, FakeAdapter, readFakeScript } from './FakeAdapter'

const base = { conversationId: 'c1', accountId: 'a' }

describe('FakeAdapter', () => {
  it('answers from each account queue in order, before the send resolves', async () => {
    const fake = new FakeAdapter({ accounts: [{ id: 'a', displayName: 'A', steps: [{ text: 'one', delayMs: 0 }, { text: 'two [FINAL]', delayMs: 0 }] }] })
    const got: IncomingMessage[] = []
    fake.onMessage((m) => got.push(m))
    let accepted = false
    await fake.sendMessage({ ...base, text: 'hi', onAccepted: () => { accepted = true } })
    await fake.sendMessage({ ...base, text: 'again' })
    await fake.sendMessage({ ...base, text: 'more' })
    expect(accepted).toBe(true)
    expect(got.map((m) => m.text)).toEqual(['one', 'two [FINAL]', '（剧本没有下一句）'])
    expect(fake.sent.map((s) => s.text)).toEqual(['hi', 'again', 'more'])
  })

  it('plays silence, a platform-side abort and a send error', async () => {
    const fake = new FakeAdapter({ accounts: [{ id: 'a', displayName: 'A', steps: [
      { kind: 'silent', delayMs: 0 }, { kind: 'abort', text: 'request aborted', delayMs: 0 }, { kind: 'error', text: '请先登录' }
    ] }] })
    await expect(fake.sendMessage({ ...base, text: '1' })).rejects.toMatchObject({ code: 'no-reply' })
    await expect(fake.sendMessage({ ...base, text: '2' })).rejects.toThrow('request aborted')
    await expect(fake.sendMessage({ ...base, text: '3' })).rejects.toThrow('请先登录')
  })

  it('stops waiting when the room is stopped', async () => {
    const fake = new FakeAdapter({ accounts: [{ id: 'a', displayName: 'A', steps: [{ text: 'late', delayMs: 10_000 }] }] })
    const controller = new AbortController()
    const pending = fake.sendMessage({ ...base, text: 'x', signal: controller.signal })
    controller.abort(new Error('stopped'))
    await expect(pending).rejects.toThrow('stopped')
  })

  it('is only read in an e2e run', () => {
    const script = JSON.stringify({ accounts: [{ id: 'a', displayName: 'A', steps: [] }] })
    const store = (e2e: boolean) => ({ getItem: (k: string) => (k === FAKE_SCRIPT_KEY ? script : k === 'BOTHUB_E2E' && e2e ? '1' : null) })
    expect(readFakeScript(store(false), '')).toBeUndefined()
    expect(readFakeScript(store(true), '')?.accounts[0]?.id).toBe('a')
    expect(readFakeScript(store(false), '?e2e=1')?.accounts).toHaveLength(1)
  })
})
