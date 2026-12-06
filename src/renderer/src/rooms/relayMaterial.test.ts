import { describe, expect, it } from 'vitest'
import { RELAY_HEAD, RELAY_INLINE_FULL, RELAY_TAIL_ATTACHED, RELAY_TAIL_CUT, headTail, relayFromLine, relayMaterial } from './relayMaterial'

describe('relayMaterial（GOXF #80 接力打包）', () => {
  it('不超过 1500 字原样内联', () => {
    const text = '字'.repeat(RELAY_INLINE_FULL)
    const m = relayMaterial(text, 1, 'grok')
    expect(m).toMatchObject({ mode: 'full', inline: text, attachments: [], total: RELAY_INLINE_FULL, omitted: 0 })
  })
  it('长回复 + 收附件的平台：全文作 .md 附件，内联开头 + 结尾', () => {
    const text = '头'.repeat(1000) + '中'.repeat(1000) + '交付清单：a.html'
    const m = relayMaterial(text, 2, 'grok')
    expect(m.mode).toBe('attached')
    expect(m.attachments).toHaveLength(1)
    expect(m.attachments[0]).toMatchObject({ name: 'relay-hop-2.md', mimeType: 'text/markdown' })
    expect(new TextDecoder().decode(Uint8Array.from(atob(m.attachments[0]!.dataBase64!), (c) => c.charCodeAt(0)))).toBe(text)
    expect(m.inline.startsWith('头'.repeat(RELAY_HEAD))).toBe(true)
    expect(m.inline.endsWith('交付清单：a.html')).toBe(true)
    expect(m.omitted).toBe([...text].length - RELAY_HEAD - RELAY_TAIL_ATTACHED)
  })
  it('长回复 + 不收附件的平台：开头 300 + 结尾 900，注明省略', () => {
    const text = 'a'.repeat(3000) + '结论在这里'
    const m = relayMaterial(text, 1, 'antigravity')
    expect(m.mode).toBe('cut')
    expect(m.attachments).toEqual([])
    expect(m.inline).toContain(`中间省略 ${3005 - RELAY_HEAD - RELAY_TAIL_CUT} 字`)
    expect(m.inline.endsWith('结论在这里')).toBe(true)
  })
  it('按字符切，不把 emoji 切成半个', () => {
    const cut = headTail('😀'.repeat(10), 2, 3)
    expect(cut.omitted).toBe(5)
    expect(cut.text.startsWith('😀😀\n')).toBe(true)
    expect(cut.text.endsWith('\n😀😀😀')).toBe(true)
    expect(headTail('短', 2, 3)).toEqual({ text: '短', omitted: 0 })
  })
  it('提示词说明随方式变化', () => {
    const cut = relayMaterial('b'.repeat(4000), 1, 'antigravity')
    expect(relayFromLine('调研', cut)).toContain('这里只有开头和结尾')
    const att = relayMaterial('b'.repeat(4000), 1, 'grok')
    expect(relayFromLine('调研', att)).toContain('全文见附件')
    expect(relayFromLine('调研', relayMaterial('短句', 1, 'grok'))).toBe('@调研 把任务接力给你，他的回复：\n短句')
  })
})
