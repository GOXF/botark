import { describe, expect, it } from 'vitest'
import { isTransientReply } from './transientReply'

describe('isTransientReply', () => {
  it.each(['正在思考…', '努力思考中...', '正在检索', '仍在发送中', 'Thinking…', 'Searching...', 'Working on it', '…', '...', '[FINAL] 正在思考…', '正在联网搜索，请稍候'])('%s 是占位话', (t) => {
    expect(isTransientReply(t)).toBe(true)
  })
  it.each(['', '我正在思考你的问题，答案是 42', '好的', 'Thinking about it, the answer is 42.', '[FINAL]\n结论：用 SQLite', '正在思考的人是谁？这个问题的出处在《论语》'])('%s 不是', (t) => {
    expect(isTransientReply(t)).toBe(false)
  })
})
