import { describe, expect, it } from 'vitest'
import { cdpFileKey, isCdpFilePath, mentionedFileNames, replyExpectsFile } from './cdpFallback'

describe('replyExpectsFile (GX-021 什么时候算「该有文件」)', () => {
  it('file name + delivery word', () => {
    expect(replyExpectsFile('落地页已生成：landing.html，请查收。')).toBe(true)
    expect(replyExpectsFile("Here's the report.pdf you asked for.")).toBe(true)
    expect(replyExpectsFile('我把结果保存到 结果表.xlsx 了')).toBe(true)
  })

  it('a workspace path alone counts', () => {
    expect(replyExpectsFile('写好了 /workspace/built/site/index.html')).toBe(true)
    expect(replyExpectsFile('[下载](sandbox:/mnt/data/out.csv)')).toBe(true)
  })

  it('a file name without delivery words does not', () => {
    expect(replyExpectsFile('你说的 config.json 里那一项是什么意思？')).toBe(false)
    expect(replyExpectsFile('好的，明白了。')).toBe(false)
  })

  it('file names inside code blocks do not count', () => {
    expect(replyExpectsFile('已生成示例：\n```\nimport x from "./a.json"\nopen("out.csv")\n```')).toBe(false)
  })

  it('empty / huge text does not', () => {
    expect(replyExpectsFile('')).toBe(false)
    expect(replyExpectsFile('已生成 a.pdf '.repeat(3000))).toBe(false)
  })
})

describe('mentionedFileNames', () => {
  it('collects lower-cased unique names', () => {
    expect(mentionedFileNames('已生成 Report.PDF 和 report.pdf，还有 图.png')).toEqual(['report.pdf', '图.png'])
  })
})

describe('cdpFileKey', () => {
  it('accepts only <16 hex>-<name> with no path parts', () => {
    expect(cdpFileKey('cdpfile://0123456789abcdef-landing.html')).toBe('0123456789abcdef-landing.html')
    expect(cdpFileKey('cdpfile://0123456789abcdef-../../etc/passwd')).toBeUndefined()
    expect(cdpFileKey('cdpfile://0123456789abcdef-a\\b.txt')).toBeUndefined()
    expect(cdpFileKey('cdpfile://xyz-a.txt')).toBeUndefined()
    expect(cdpFileKey('https://x/0123456789abcdef-a.txt')).toBeUndefined()
    expect(isCdpFilePath(undefined)).toBe(false)
  })
})
