import { describe, expect, it } from 'vitest'
import { parseChatControl } from './chatControl'

describe('parseChatControl', () => {
  it.each(['暂停', '先停一下', '等一下。', '请暂停一下', 'Pause', 'hold on!'])('%s → pause', (t) => {
    expect(parseChatControl(t)).toBe('pause')
  })
  it.each(['继续', '继续吧', '接着做', 'resume', 'Go on.', '好，继续'])('%s → resume', (t) => {
    expect(parseChatControl(t)).toBe('resume')
  })
  it.each(['怎么暂停？', '@A 继续', '继续\n写完', '继续写第三章', '把暂停按钮做大一点', '暂停'.padEnd(31, '的'), ''])('%s → none', (t) => {
    expect(parseChatControl(t)).toBeUndefined()
  })
})
