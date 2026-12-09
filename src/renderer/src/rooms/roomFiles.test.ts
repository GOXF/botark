import { describe, expect, it } from 'vitest'
import { turnPrompt, type CollabRoom, type RoomMember } from './model'
import { deriveRoomTasks } from '@/workspace/roomTasks'
import {
  EXCERPT_CHARS, MAX_TURN_FILES, carryCandidates, defaultCarryIds, fileDeliveryBlock, fileGroups, fileNotices,
  filesNeedingBytes, formatFileSize, planFileDelivery, roomFiles, textExcerpt, toCarried, turnFiles, type FileBytes
} from './roomFiles'

const member = (botId: string, name: string, platform: RoomMember['platform'], extra: Partial<RoomMember> = {}): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform, cursor: 0, ...extra }) as RoomMember

const b64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
const scope = (botId: string) => ({ accountId: `acc-${botId}`, platform: 'hark' as const, sessionId: `s-${botId}` })

function room(patch: Partial<CollabRoom> = {}): CollabRoom {
  return {
    id: 'r', title: '开发组', mode: 'auto', limit: 20, brief: '做首页',
    members: [member('hark', 'Hark', 'hark'), member('grok', 'Grok', 'grok'), member('ds', '豆包', 'ds-bot')],
    messages: [
      { id: 'u1', author: 'User', text: '按需求做首页', createdAt: 1, attachments: [{ id: 'a', name: '需求.md', size: 2048, mimeType: 'text/markdown', dataBase64: b64('# 需求\n按钮要大') }] },
      { id: 'h1', author: 'Hark', authorBotId: 'hark', text: '第一版', createdAt: 2, media: [{ kind: 'file', path: 'hark://files/landing.html', name: 'landing.html' }], mediaSource: scope('hark') },
      { id: 'h2', author: 'Hark', authorBotId: 'hark', text: '首页做好了 @Grok 审一下', createdAt: 3, media: [{ kind: 'file', path: 'hark://files/landing-2.html', name: 'landing.html', mimeType: 'text/html' }], mediaSource: scope('hark') },
      { id: 'g1', author: 'Grok', authorBotId: 'grok', text: '[FINAL] 评审完，见 评审意见.pdf；landing.html 可以上线', createdAt: 4, media: [{ kind: 'file', path: 'grok://doc/1', name: '评审意见.pdf' }], mediaSource: { accountId: 'acc-grok', platform: 'grok' } }
    ],
    ...patch
  }
}

describe('GOXF #83 群文件 · 清单', () => {
  it('registers user attachments and member media; same name gets versions', () => {
    const files = roomFiles(room())
    expect(files.map((f) => [f.name, f.source, f.fromName, f.version, f.versions])).toEqual([
      ['需求.md', 'attachment', '你', 1, 1],
      ['landing.html', 'media', 'Hark', 1, 2],
      ['landing.html', 'media', 'Hark', 2, 2],
      ['评审意见.pdf', 'media', 'Grok', 1, 1]
    ])
    expect(files[1]).toMatchObject({ mimeType: 'text/html', path: 'hark://files/landing.html', scope: scope('hark') })
    expect(files[3]!.mimeType).toBe('application/pdf')
  })

  it('skips notices and private memory results', () => {
    const r = room()
    r.messages.push({ id: 'n', author: 'BotArk', notice: true, text: 'x', attachments: [{ id: 'z', name: 'z.txt', size: 1, mimeType: 'text/plain' }] })
    r.messages.push({ id: 'p', author: 'BotArk', authorBotId: 'grok', privateTo: 'grok', text: 'x', media: [{ kind: 'file', path: 'p', name: 'p.txt' }] })
    expect(roomFiles(r).map((f) => f.name)).not.toContain('z.txt')
    expect(roomFiles(r).map((f) => f.name)).not.toContain('p.txt')
  })

  it('groups by member: you first, then member order, newest first', () => {
    const groups = fileGroups(room())
    expect(groups.map((g) => g.name)).toEqual(['你', 'Hark', 'Grok'])
    expect(groups[1]!.files.map((f) => f.version)).toEqual([2, 1])
  })
})

describe('GOXF #83 群文件 · 传给下一位', () => {
  it('a member named next gets the files posted since it last spoke, latest version per name, not its own', () => {
    const r = room()
    const grok = r.members[1]!
    const files = turnFiles(r, grok, r.messages[2])
    expect(files.map((f) => [f.name, f.version])).toEqual([['需求.md', 1], ['landing.html', 2]])
    // Its cursor moved past them: nothing new to send.
    expect(turnFiles(r, { ...grok, cursor: 3 }, r.messages[2])).toEqual([])
    // Hark never gets its own files back.
    expect(turnFiles(r, r.members[0]!, r.messages[3]).map((f) => f.name)).toEqual(['需求.md', '评审意见.pdf'])
  })

  it('leaves the trigger\'s own attachments to the existing path, respects the topic start and the cap', () => {
    const r = room()
    expect(turnFiles(r, r.members[0]!, r.messages[0])).toEqual([])
    expect(turnFiles({ ...r, topicStartId: 'h1' }, r.members[1]!, r.messages[2]).map((f) => f.messageId)).toEqual(['h2'])
    const many = room({ messages: Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, author: 'Hark', authorBotId: 'hark', text: '', media: [{ kind: 'file' as const, path: `p${i}`, name: `f${i}.txt` }] })) })
    expect(turnFiles(many, many.members[1]!).map((f) => f.name)).toEqual(['f3.txt', 'f4.txt', 'f5.txt', 'f6.txt', 'f7.txt'].slice(-MAX_TURN_FILES))
  })

  it('platforms that take files get attachments; others get name, type, size and the first 300 characters', () => {
    const r = room()
    const files = turnFiles(r, r.members[1]!, r.messages[2])
    const html = `<html>${'很'.repeat(400)}</html>`
    const bytes = new Map<string, FileBytes>(files.map((f) => [f.id, { dataBase64: f.dataBase64 ?? b64(html) }]))

    const toGrok = planFileDelivery('grok', files, bytes)
    expect(toGrok.attach.map((a) => a.attachment.name)).toEqual(['需求.md', 'landing.html'])
    expect(toGrok.attach[1]!.attachment).toMatchObject({ mimeType: 'text/html', dataBase64: b64(html) })
    expect(fileNotices(toGrok, { name: 'Grok' })).toEqual([{ kind: 'sent', text: '需求.md（来自 你）、landing.html（来自 @Hark）已作附件发给 @Grok' }])
    expect(fileDeliveryBlock(toGrok)).toContain('随这条消息发给你的附件')

    const toDs = planFileDelivery('ds-bot', files, bytes)
    expect(toDs.attach).toEqual([])
    expect(toDs.summarize.map((s) => s.reason)).toEqual(['platform', 'platform'])
    const block = fileDeliveryBlock(toDs)
    expect(block).toContain('[文件：landing.html（来自 @Hark）] 网页 ·')
    expect(block).toContain(`开头 ${EXCERPT_CHARS} 字`)
    expect(toDs.summarize[1]!.excerpt).toBe(`${`<html>${'很'.repeat(400)}`.slice(0, EXCERPT_CHARS)}…`)
    expect(fileNotices(toDs, { name: '豆包' })[0]).toEqual({ kind: 'summary', text: '@豆包 收不了附件：需求.md、landing.html 改发文件名、大小和前 300 字' })
  })

  it('a file whose content could not be read is summarised, and only needed files are fetched', () => {
    const r = room()
    const files = turnFiles(r, r.members[0]!, r.messages[3])
    const plan = planFileDelivery('hark', files, new Map())
    expect(plan.summarize.map((s) => [s.file.name, s.reason])).toEqual([['需求.md', 'unavailable'], ['评审意见.pdf', 'unavailable']])
    expect(fileNotices(plan, { name: 'Hark' })[0]!.text).toBe('需求.md、评审意见.pdf 没取到内容或太大，只给 @Hark 发了文件名和大小')
    // ds-bot takes neither: only the text file is worth fetching (for its excerpt).
    expect(filesNeedingBytes('ds-bot', files).map((f) => f.name)).toEqual(['需求.md'])
  })

  it('other members\' prompts tag files a member posted', () => {
    const r = room()
    const prompt = turnPrompt(r, r.members[2]!, r.messages[2])
    expect(prompt).toContain('[文件：landing.html（来自 @Hark）]')
    expect(prompt).toContain('[文件：评审意见.pdf（来自 @Grok）]')
  })

  it('helpers: size and excerpt', () => {
    expect(formatFileSize(512)).toBe('512 B')
    expect(formatFileSize(18 * 1024)).toBe('18 KB')
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3 MB')
    expect(formatFileSize(undefined)).toBe('大小未知')
    expect(textExcerpt(b64('  短文本  '))).toBe('短文本')
  })
})

describe('GOXF #83 群文件 · 群间交接', () => {
  it('defaults to the [FINAL]\'s own files and files it names; candidates are latest versions up to the [FINAL]', () => {
    const r = room()
    const candidates = carryCandidates(r, 'g1')
    expect(candidates.map((f) => [f.name, f.version])).toEqual([['评审意见.pdf', 1], ['landing.html', 2], ['需求.md', 1]])
    const picked = defaultCarryIds(candidates, r.messages[3]!)
    expect(candidates.filter((f) => picked.includes(f.id)).map((f) => f.name)).toEqual(['评审意见.pdf', 'landing.html'])
  })

  it('carried files keep where they came from and register in the receiving group', () => {
    const r = room()
    const carried = toCarried(carryCandidates(r, 'g1'), r.title)
    expect(carried[1]).toMatchObject({ name: 'landing.html', fromName: '开发组 · @Hark', path: 'hark://files/landing-2.html', source: scope('hark') })
    expect(carried[2]).toMatchObject({ name: '需求.md', fromName: '开发组 · 你' })
    expect(carried[2]!.dataBase64).toBeTruthy()

    const target = room({
      id: 't', title: '评审组', members: [member('kimi', 'Kimi', 'meta-muse')],
      messages: [{ id: 'in', author: '开发组 交来需求', text: '请评审', handoff: { roomId: 'r', messageId: 'g1' }, carriedFiles: carried }]
    })
    expect(fileGroups(target).map((g) => g.name)).toEqual(['开发组 交来'])
    const files = turnFiles(target, target.members[0]!, target.messages[0])
    expect(files.map((f) => [f.name, f.source, f.scope?.accountId])).toEqual([
      ['评审意见.pdf', 'carried', 'acc-grok'], ['landing.html', 'carried', 'acc-hark'], ['需求.md', 'carried', undefined]
    ])
    expect(turnPrompt(target, target.members[0]!, target.messages[0])).toContain('[文件：landing.html（来自 开发组 · @Hark）]')
  })
})

describe('GOXF #83 群文件 · 系统行不是失败', () => {
  it('a 已作附件 line between the hand-over and the reply leaves the task done', () => {
    const r = room({
      messages: [
        { id: 'u', author: 'User', text: '做首页', createdAt: 1 },
        { id: 'h', author: 'Hark', authorBotId: 'hark', text: '做好了 @Grok 审一下？', createdAt: 2, handoffBotIds: ['grok'] },
        { id: 'n', author: 'BotArk', notice: true, fileNote: 'sent', text: 'landing.html（来自 @Hark）已作附件发给 @Grok', createdAt: 3 },
        { id: 'g', author: 'Grok', authorBotId: 'grok', text: '看了，可以', createdAt: 4 }
      ]
    })
    expect(deriveRoomTasks(r).counts.failed).toBe(0)
  })
})
