import { describe, expect, it } from 'vitest'
import { joinReplyParts, postedBodies } from './replyParts'

describe('joinReplyParts', () => {
  it('merges every part’s [HANDOFF] into one header and hides the markers', () => {
    const out = joinReplyParts(['[HANDOFF] ["a","b"]\n派单一', '[HANDOFF] ["b","c"]\n派单二'])
    expect(out).toBe('[HANDOFF] ["a","b","c"]\n派单一\n\n派单二')
  })
  it('keeps [FINAL] when nobody is handed off, even in a later part', () => {
    expect(joinReplyParts(['先说明', '[FINAL]\n结论'])).toBe('[FINAL] 先说明\n\n结论')
  })
  it('handoff wins over final', () => {
    expect(joinReplyParts(['[HANDOFF] ["a"]\n派单', '[FINAL]\n结论']).startsWith('[HANDOFF] ["a"]\n')).toBe(true)
  })
  it('drops parts already posted by this member', () => {
    const posted = postedBodies([{ authorBotId: 'x', text: '[FINAL]\n旧的  结论' }, { text: '别人' }], 'x')
    expect(joinReplyParts(['旧的 结论', '新的'], posted)).toBe('新的')
  })
  it('leaves a malformed header as text', () => {
    expect(joinReplyParts(['[HANDOFF] [oops]\n正文'])).toBe('[HANDOFF] [oops]\n正文')
  })
})
