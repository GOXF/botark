import { describe, expect, it } from 'vitest'
import { parsePairingUri, type MobileRelayCommand, type MobileSendCommand } from '@shared/mobileSync'
import { MobileSyncServer, readReply } from './mobileSyncServer'

// GOXF #92: quote reply on /send, the new /recall route, and the larger /send body for files.

async function paired(server: MobileSyncServer) {
  const { port, pairUri } = await server.start()
  const base = `http://127.0.0.1:${port}`
  const res = await fetch(`${base}/api/mobile/v1/pair`, {
    method: 'POST', body: JSON.stringify({ pairToken: parsePairingUri(pairUri!)?.token })
  })
  const { deviceToken } = await res.json() as { deviceToken: string }
  return (path: string, body?: unknown) => fetch(`${base}/api/mobile/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${deviceToken}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
}

describe('readReply', () => {
  it('keeps a quote, drops malformed fields, and caps the quote length', () => {
    expect(readReply({ replyToId: ' m1 ', replyQuote: ' 原文 ' })).toEqual({ replyToId: 'm1', replyQuote: '原文' })
    expect(readReply({ replyQuote: '只有引文' })).toEqual({ replyQuote: '只有引文' })
    expect(readReply({ replyToId: 'm1' })).toEqual({})
    expect(readReply({ replyToId: 3, replyQuote: ['x'] })).toEqual({})
    expect(readReply({ replyToId: 'x'.repeat(300), replyQuote: 'q' })).toEqual({})
    expect(readReply({ replyQuote: 'y'.repeat(5000) }).replyQuote).toHaveLength(2000)
  })
})

describe('MobileSyncServer #92 routes', () => {
  it('passes replyToId / replyQuote through /send and leaves older clients unchanged', async () => {
    const sends: MobileSendCommand[] = []
    const server = new MobileSyncServer({
      defaultPort: 0,
      onSendMessage: async (cmd) => { sends.push(cmd); return { ok: true, messageId: cmd.clientMessageId } }
    })
    try {
      const post = await paired(server)
      expect((await post('bots/b1/send', { text: '前两处的链接', clientMessageId: 'c1', replyToId: 'm9', replyQuote: '数据来源有三处' })).status).toBe(200)
      expect((await post('bots/b1/send', { text: '旧客户端', clientMessageId: 'c2' })).status).toBe(200)
      expect(sends).toEqual([
        { botId: 'b1', text: '前两处的链接', clientMessageId: 'c1', replyToId: 'm9', replyQuote: '数据来源有三处' },
        { botId: 'b1', text: '旧客户端', clientMessageId: 'c2' }
      ])
    } finally {
      await server.stop()
    }
  })

  it('relays recall and retry as commands', async () => {
    const commands: MobileRelayCommand[] = []
    const server = new MobileSyncServer({ defaultPort: 0, onCommand: (cmd) => commands.push(cmd) })
    try {
      const post = await paired(server)
      expect((await post('bots/b1/messages/m%2F1/recall')).status).toBe(200)
      expect((await post('bots/b1/messages/m2/retry')).status).toBe(200)
      expect(commands).toEqual([
        { kind: 'recallMessage', botId: 'b1', messageId: 'm/1' },
        { kind: 'retryMessage', botId: 'b1', messageId: 'm2' }
      ])
    } finally {
      await server.stop()
    }
  })

  it('accepts a /send body above the old 16 MB cap (files up to the desktop 50 MB limit)', async () => {
    const sends: MobileSendCommand[] = []
    const server = new MobileSyncServer({
      defaultPort: 0,
      onSendMessage: async (cmd) => { sends.push(cmd); return { ok: true, messageId: cmd.clientMessageId } }
    })
    try {
      const post = await paired(server)
      const data = 'A'.repeat(20 * 1024 * 1024)
      const res = await post('bots/b1/send', {
        text: '', clientMessageId: 'big',
        attachments: [{ name: 'big.zip', mimeType: 'application/zip', dataUrl: `data:application/zip;base64,${data}` }]
      })
      expect(res.status).toBe(200)
      expect(sends[0]?.attachments?.[0]?.name).toBe('big.zip')
    } finally {
      await server.stop()
    }
  })
})
