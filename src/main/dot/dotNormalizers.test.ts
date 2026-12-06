import { describe, expect, it } from 'vitest'
import { dotAttachmentsToMedia, dotAttachmentsToWidgets, isDotAckMessage, normalizeRoomMessage } from './dotNormalizers'
import { scrubDotWidget } from './dotWidgetLog'

const bot = (content: Record<string, unknown>) =>
  normalizeRoomMessage({ id: 'm1', room_id: 'r1', account_user_id: 'calpico-member-1', content }, 'r1')

describe('GOXF Dot reply cards', () => {
  it('keeps widget attachments (even without id/url) and turns them into info cards', () => {
    const msg = bot({
      text: '项目名留空了，我会先确认有没有可用的 SSH 密钥。',
      attachments: [
        { type: 'widget', widget: { type: 'browser_session', title: '登录以继续', subtitle: '你的 dot 的浏览器', screenshot_url: 'https://cdn.example.com/s.png' } },
        { type: 'widget', widget: { type: 'login_request', title: '登录 ssh.zovps.com', domain: 'ssh.zovps.com', button: { label: '登录', url: 'https://chatgpt.com/dots/login?x=1' } } },
        { type: 'file', file: { id: 'f1', name: 'a.txt' } }
      ]
    })
    expect(msg.attachments?.filter((a) => a.widget)).toHaveLength(2)
    expect(dotAttachmentsToMedia(msg.attachments)?.map((m) => m.name)).toEqual(['a.txt'])
    const cards = dotAttachmentsToWidgets(msg.attachments, msg.id)!
    expect(cards).toHaveLength(2)
    expect(cards[0]).toMatchObject({ kind: 'info_card', title: '登录以继续', subtitle: '你的 dot 的浏览器', imageUrl: 'https://cdn.example.com/s.png', buttonLabel: '在 Dot 网页查看' })
    expect(cards[1]).toMatchObject({ title: '登录 ssh.zovps.com', subtitle: 'ssh.zovps.com', url: 'https://chatgpt.com/dots/login?x=1', buttonLabel: '登录' })
  })

  it('reads content.widgets / content.cards, and an unknown card still shows', () => {
    const msg = bot({ text: '', widgets: [{ kind: 'mystery' }], cards: [{ heading: '选一个项目' }] })
    const cards = dotAttachmentsToWidgets(msg.attachments, msg.id)!
    expect(cards.map((c) => c.kind === 'info_card' && c.title)).toEqual(['Dot 发来一张卡片', '选一个项目'])
  })

  it('a reply carrying a card is not treated as a placeholder', () => {
    const msg = bot({ text: '我先去看看，稍等', attachments: [{ type: 'widget', widget: { title: '登录' } }] })
    expect(isDotAckMessage(msg)).toBe(false)
  })

  it('does not send http (non-https) links or pictures', () => {
    const msg = bot({ attachments: [{ type: 'card', title: 'x', url: 'http://a.test', image_url: 'javascript:alert(1)' }] })
    const card = dotAttachmentsToWidgets(msg.attachments, msg.id)![0]!
    expect(card).not.toHaveProperty('url')
    expect(card).not.toHaveProperty('imageUrl')
  })

  it('scrubs secrets and URL queries from the local card log', () => {
    expect(scrubDotWidget({ access_token: 'abc', url: 'https://a.test/x?sig=1', nested: { password: 'p' } }))
      .toEqual({ access_token: '[removed]', url: 'https://a.test/x?…', nested: { password: '[removed]' } })
  })
})
