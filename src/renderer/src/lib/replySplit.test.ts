import { describe, expect, it } from 'vitest'
import { LEAD_MAX_CHARS, splitLongReply } from './replySplit'

const para = (n: number) => '内容'.repeat(n)
// Hark summary card as main writes it: `### 标题` then the card's own markdown.
const summary = `### 飞鸽多店铺 · 成员上下文汇总\n\n## 一、来源可信度\n${para(150)}\n\n## 二、店铺\n| 店 | 人 |\n|---|---|\n| A | 1 |\n${para(100)}`

describe('splitLongReply', () => {
  it('keeps a short reply as one bubble', () => {
    expect(splitLongReply('好的，已经处理。')).toBeNull()
    expect(splitLongReply(`## 小标题\n${para(50)}`)).toBeNull()
  })

  it('leaves the opening as a bubble and titles the card by its own first heading', () => {
    const lead = '我把三个店铺的成员上下文都看了一遍，结论如下。'
    const split = splitLongReply(`${lead}\n\n${summary}`)
    expect(split?.lead).toBe(lead)
    expect(split?.article).toBe(summary)
    expect(split?.title).toBe('飞鸽多店铺 · 成员上下文汇总')
    expect(split?.body.startsWith('## 一、来源可信度')).toBe(true)
    expect(split?.body).not.toContain('成员上下文汇总')
  })

  it('takes a document title (# 标题) followed by body text', () => {
    const doc = `# 周报\n\n${para(200)}\n\n## 下周\n${para(10)}`
    const split = splitLongReply(`先说结论：都按时完成了。\n\n${doc}`)
    expect(split?.lead).toBe('先说结论：都按时完成了。')
    expect(split?.title).toBe('周报')
    expect(split?.body.startsWith(para(5))).toBe(true)
  })

  it('without an opening, the whole reply is the card and the title line is not repeated', () => {
    const split = splitLongReply(summary)
    expect(split?.lead).toBe('')
    expect(split?.article).toBe(summary)
    expect(split?.title).toBe('飞鸽多店铺 · 成员上下文汇总')
    expect(split?.body.startsWith('## 一、来源可信度')).toBe(true)
  })

  it('a long opening stays in the card (old rule, first heading as title)', () => {
    const lead = '字'.repeat(LEAD_MAX_CHARS + 1)
    const text = `${lead}\n\n## 一、来源可信度\n${para(20)}`
    const split = splitLongReply(text)
    expect(split?.lead).toBe('')
    expect(split?.article).toBe(text)
    expect(split?.title).toBe('一、来源可信度')
    expect(split?.body).toBe(text)
  })

  it('does not split when the rest alone would not be long', () => {
    const text = `${'开头'.repeat(150)}\n\n## 小结\n${para(50)}`
    const split = splitLongReply(text)
    expect(split?.lead).toBe('')
    expect(split?.article).toBe(text)
  })

  it('splits before a table or code block too', () => {
    const table = `| 项 | 值 |\n|---|---|\n${'| a | b |\n'.repeat(60)}`
    const split = splitLongReply(`结果见下表。\n\n${table}`)
    expect(split?.lead).toBe('结果见下表。')
    expect(split?.title).toBeUndefined()
    expect(split?.body).toBe(table.trim())
  })
})
