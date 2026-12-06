import { describe, expect, it } from 'vitest'
import type { RoomMember } from './model'
import {
  REVIEW_INLINE_MAX, clampRelayHops, clip, lockBatches, mentionsEveryone, parallelPrompt, parallelTargets,
  relayNext, relayPrompt, relayStart, reviewMaterial, reviewPrompt, reviewStageAt, stageLabel, storedWorkflow, workflowOf
} from './roomWorkflow'

const m = (name: string, accountId = name, platform: RoomMember['platform'] = 'dot'): RoomMember =>
  ({ botId: name, name, accountId, platform, cursor: 0 })
const [A, B, C, D] = [m('Alpha'), m('Beta'), m('Gamma'), m('Delta')]
const roster = [A, B, C, D]
const allOnline = () => true
const base = { roomTitle: '方案群', member: A, roster, brief: '写一份发布计划' }

describe('字段与持久化', () => {
  it('未知或缺省的 workflow 当 default，relayHops 夹在 1–3', () => {
    expect(storedWorkflow('parallel')).toBe('parallel')
    expect(storedWorkflow('default')).toBeUndefined()
    expect(storedWorkflow('chaos')).toBeUndefined()
    expect(workflowOf({})).toBe('default')
    expect(workflowOf({ workflow: 'relay' })).toBe('relay')
    expect([clampRelayHops(0), clampRelayHops(2.4), clampRelayHops(9), clampRelayHops('2')]).toEqual([1, 2, 3, undefined])
  })
  it('阶段标签', () => {
    expect([
      stageLabel({ kind: 'draft', index: 1 }), stageLabel({ kind: 'review', index: 2 }), stageLabel({ kind: 'final', index: 3 }),
      stageLabel({ kind: 'relay', index: 0 }), stageLabel({ kind: 'relay', index: 1 }), stageLabel({ kind: 'parallel', index: 0 })
    ]).toEqual(['初稿', '审阅 #1', '定稿', '接力起点', '接力 #1', '并行'])
  })
})

describe('并行：目标选择', () => {
  it('识别 @全体 / @所有人 / @all，忽略代码与邮箱', () => {
    expect(mentionsEveryone('@全体 看一下')).toBe(true)
    expect(mentionsEveryone('请＠所有人回复')).toBe(true)
    expect(mentionsEveryone('@everyone ping')).toBe(true)
    expect(mentionsEveryone('@Allen 你好')).toBe(false)
    expect(mentionsEveryone('mail me@all.com')).toBe(false)
    expect(mentionsEveryone('`@全体` 是语法')).toBe(false)
  })
  it('@全体 或无 @ → 所有在线成员；@ 具体成员 → 只发给他们', () => {
    const online = (x: RoomMember) => x !== C
    expect(parallelTargets('大家怎么看', roster, online)).toEqual([A, B, D])
    expect(parallelTargets('@全体 @Beta 看看', roster, online)).toEqual([A, B, D])
    expect(parallelTargets('@Gamma @Beta 看看', roster, online)).toEqual([C, B])
    expect(parallelTargets('无人在线', roster, () => false)).toEqual(roster)
  })
  it('同账号成员分到不同批（turnLockKey 互斥），顺序不变', () => {
    const shared = [m('A1', 'acc'), m('B1', 'b'), m('A2', 'acc'), m('A3', 'acc'), m('C1', 'c')]
    expect(lockBatches(shared, (x) => x.accountId).map((b) => b.map((x) => x.name)))
      .toEqual([['A1', 'B1', 'C1'], ['A2'], ['A3']])
  })
  it('并行提示词要求独立回答', () => {
    const prompt = parallelPrompt(base)
    expect(prompt).toContain('@Alpha')
    expect(prompt).toContain('各自独立')
    expect(prompt).toContain('写一份发布计划')
  })
})

describe('评审：阶段与提示词', () => {
  it('阶段排布', () => {
    expect([0, 1, 2, 3].map((i) => reviewStageAt(i, 4).kind)).toEqual(['draft', 'review', 'review', 'final'])
    expect([0, 1].map((i) => reviewStageAt(i, 2).kind)).toEqual(['draft', 'final'])
    expect(reviewStageAt(0, 1).kind).toBe('final')
    expect(reviewStageAt(2, 4).index).toBe(3)
  })
  it('各阶段提示词', () => {
    const draft = reviewPrompt({ ...base, stage: { kind: 'draft', index: 1 }, total: 3 })
    expect(draft).toContain('出初稿')
    expect(draft).not.toContain('第一行单独写 [FINAL]')
    const review = reviewPrompt({ ...base, member: B, stage: { kind: 'review', index: 2 }, total: 3, previous: '初稿内容' })
    expect(review).toContain('漏洞')
    expect(review).toContain('初稿内容')
    const final = reviewPrompt({ ...base, member: C, stage: { kind: 'final', index: 3 }, total: 3, previous: '稿+意见' })
    expect(final).toContain('综合定稿')
    expect(final).toContain('[FINAL]')
    expect(reviewPrompt({ ...base, stage: { kind: 'final', index: 1 }, total: 1 })).toContain('直接给出定稿')
  })
  it('前稿 ≤1200 字内联；更长时能收附件就给 review-stage-N.md，否则截断到 4500 字', () => {
    expect(reviewMaterial('短稿', 1, 'dot')).toEqual({ inline: '短稿', attachments: [], truncated: false })
    const long = '审'.repeat(1300)
    const attached = reviewMaterial(long, 2, 'dot')
    expect(attached.attachments).toHaveLength(1)
    expect(attached.attachments[0]).toMatchObject({ name: 'review-stage-2.md', mimeType: 'text/markdown' })
    expect(new TextDecoder().decode(Uint8Array.from(atob(attached.attachments[0]!.dataBase64!), (c) => c.charCodeAt(0)))).toBe(long)
    expect(attached.inline).toContain('review-stage-2.md')
    expect(attached.truncated).toBe(false)
    // antigravity 只收文字、Hermes 只收图：内联
    const small = reviewMaterial(long, 2, 'hermes')
    expect(small).toMatchObject({ attachments: [], truncated: false })
    expect(small.inline).toContain(long)
    const huge = '字'.repeat(6000)
    const cut = reviewMaterial(huge, 3, 'antigravity')
    expect(cut.truncated).toBe(true)
    expect(cut.inline).toContain('已截断')
    expect([...cut.inline.split('\n\n（')[0]!].length).toBe(REVIEW_INLINE_MAX + 1) // 含省略号
  })
  it('按字符截断（emoji 不被劈开）', () => {
    expect(clip('😀😀😀', 2)).toBe('😀😀…')
    expect(clip('abc', 5)).toBe('abc')
  })
})

describe('接力：目标与防绕圈', () => {
  it('起点：@ 谁就谁（最多 2 人），没 @ 就第一个在线成员', () => {
    expect(relayStart('@Beta @Gamma @Delta 开始', roster, allOnline)).toEqual([B, C])
    expect(relayStart('开始', roster, (x) => x !== A)).toEqual([B])
  })
  it('每跳最多 2 人，去掉自己与走过的人，带上点他的那条回复', () => {
    const text = '@Alpha @Beta @Gamma @Delta 交给你们\n' + 'x'.repeat(800)
    const next = relayNext([{ botId: 'Beta', name: 'Beta', text }], roster, new Set(['Alpha', 'Beta']), 0, 2)
    expect(next.map((t) => t.member.name)).toEqual(['Gamma', 'Delta'])
    expect(next[0]!.from.text).toBe(text)
  })
  it('两条回复点到同一人只算一次；A↔B 互相点不会绕圈', () => {
    const replies = [
      { botId: 'Alpha', name: 'Alpha', text: '@Gamma 接着' },
      { botId: 'Beta', name: 'Beta', text: '@Gamma @Alpha 接着' }
    ]
    expect(relayNext(replies, roster, new Set(['Alpha', 'Beta']), 0, 3).map((t) => t.member.name)).toEqual(['Gamma'])
    expect(relayNext([{ botId: 'Gamma', name: 'Gamma', text: '@Alpha @Beta 回去' }], roster, new Set(['Alpha', 'Beta', 'Gamma']), 1, 3)).toEqual([])
  })
  it('到 N 跳上限不再接力', () => {
    const reply = [{ botId: 'Alpha', name: 'Alpha', text: '@Beta 接' }]
    expect(relayNext(reply, roster, new Set(['Alpha']), 1, 2)).toHaveLength(1)
    expect(relayNext(reply, roster, new Set(['Alpha']), 2, 2)).toEqual([])
  })
  it('接力提示词：带上一跳摘录与已发言名单；最后一棒不让再点', () => {
    const mid = relayPrompt({ ...base, member: B, hop: 1, maxHops: 2, from: { name: 'Alpha', material: { mode: 'full', inline: '前文', attachments: [], total: 2, omitted: 0 } }, visitedNames: ['Alpha', 'Beta'] })
    expect(mid).toContain('@Alpha 把任务接力给你')
    expect(mid).toContain('前文')
    expect(mid).toContain('最多点 2 人')
    expect(mid).toContain('@Alpha、@Beta')
    expect(relayPrompt({ ...base, hop: 2, maxHops: 2, visitedNames: [] })).toContain('最后一棒')
  })
})

describe('GOXF #76 reviewVerdict', () => {
  it('reads the last lines only', async () => {
    const { reviewVerdict } = await import('./roomWorkflow')
    expect(reviewVerdict('1. 改标题\n结论：不通过')).toBe('fail')
    expect(reviewVerdict('没问题\n\n**结论：** 通过')).toBe('pass')
    expect(reviewVerdict('结论: 未通过\n')).toBe('fail')
    expect(reviewVerdict('Verdict: PASS')).toBe('pass')
    expect(reviewVerdict('结论：不通过\na\nb\nc')).toBeUndefined()
    expect(reviewVerdict('看起来可以通过')).toBeUndefined()
  })
})

describe('GOXF #76 stageVerdict（气泡结论胶囊）', () => {
  it('only review / recheck get a verdict; missing line = none', async () => {
    const { stageVerdict } = await import('./roomWorkflow')
    expect(stageVerdict({ kind: 'review', index: 2 }, '1. 时间\n结论：不通过')).toBe('fail')
    expect(stageVerdict({ kind: 'recheck', index: 2, attempt: 1 }, '改好了\n结论：通过')).toBe('pass')
    expect(stageVerdict({ kind: 'review', index: 3 }, '看起来可以。')).toBe('none')
    expect(stageVerdict({ kind: 'repair', index: 2, attempt: 1 }, '结论：不通过')).toBeUndefined()
    expect(stageVerdict({ kind: 'draft', index: 0 }, '结论：通过')).toBeUndefined()
    expect(stageVerdict(undefined, '结论：通过')).toBeUndefined()
  })
  it('labels repair / recheck with attempt', () => {
    expect(stageLabel({ kind: 'repair', index: 2, attempt: 1 })).toBe('返工 #1·第 1 次')
    expect(stageLabel({ kind: 'recheck', index: 2, attempt: 2 })).toBe('复验 #1·第 2 次')
  })
})
