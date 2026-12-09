import { describe, expect, it } from 'vitest'
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import type { WorkflowStage } from './roomWorkflow'
import { runRoomWorkflow, type WorkflowDeps, type WorkflowTurn } from './roomWorkflowRun'

const m = (name: string, accountId = name, platform: RoomMember['platform'] = 'dot'): RoomMember =>
  ({ botId: name, name, accountId, platform, cursor: 0 })

interface Log { sent: Array<{ name: string; turn: WorkflowTurn }>; posts: Array<{ name: string; text: string; stage: WorkflowStage; final: boolean }>; failed: string[]; errors: string[]; maxConcurrent: number }

function harness(room: Partial<CollabRoom> & Pick<CollabRoom, 'members'>, trigger: string, respond: (member: RoomMember, turn: WorkflowTurn) => Promise<string> | string) {
  const full: CollabRoom = { id: 'r', title: '群', brief: '', messages: [], mode: 'auto', limit: 8, ...room }
  const log: Log = { sent: [], posts: [], failed: [], errors: [], maxConcurrent: 0 }
  let running = 0
  let turns = 0
  const busy = new Set<string>()
  const deps: WorkflowDeps = {
    signal: new AbortController().signal,
    trigger: { id: 't', author: 'User', text: trigger } as RoomMessage,
    room: () => full,
    isOnline: () => true,
    lockKey: (x) => x.accountId,
    claimTurn: (batch) => {
      if (turns + batch.length > full.limit) { log.errors.push('limit'); return false }
      turns += batch.length
      return true
    },
    ask: async (member, turn) => {
      if (busy.has(member.accountId)) throw new Error('同账号并发')
      busy.add(member.accountId)
      running++
      log.maxConcurrent = Math.max(log.maxConcurrent, running)
      log.sent.push({ name: member.name, turn })
      try {
        await new Promise((r) => setTimeout(r, 5))
        return { text: await respond(member, turn) }
      } finally {
        running--
        busy.delete(member.accountId)
      }
    },
    post: (member, reply, stage, final) => { log.posts.push({ name: member.name, text: reply.text, stage, final }) },
    fail: (member) => { log.failed.push(member.name) },
    setError: (text) => { log.errors.push(text) },
    notice: (text) => { log.errors.push('提示：' + text) }
  }
  return { run: () => runRoomWorkflow(deps), log }
}

describe('并行', () => {
  it('所有人同时发，一人失败不挡别人；同账号串行', async () => {
    const members = [m('A'), m('B'), m('C', 'shared'), m('D', 'shared')]
    const { run, log } = harness({ workflow: 'parallel', members }, '@全体 说说', (member) => {
      if (member.name === 'B') throw new Error('断开')
      return `${member.name} 的看法`
    })
    await run()
    expect(log.maxConcurrent).toBe(3)
    expect(log.failed).toEqual(['B'])
    expect(log.posts.map((p) => p.name).sort()).toEqual(['A', 'C', 'D'])
    expect(log.posts.every((p) => p.stage.kind === 'parallel' && !p.final)).toBe(true)
  })
  it('limit 兜底：超出的那批不发', async () => {
    const members = [m('A'), m('B'), m('C', 'A')]
    const { run, log } = harness({ workflow: 'parallel', members, limit: 2 }, '说说', (x) => x.name)
    await run()
    expect(log.posts.map((p) => p.name)).toEqual(['A', 'B'])
    expect(log.errors).toEqual(['limit'])
  })
})

describe('评审', () => {
  it('初稿 → 审阅 → 定稿，后一位拿到前面的稿与意见', async () => {
    const members = [m('A'), m('B'), m('C')]
    const { run, log } = harness({ workflow: 'review', members }, '写计划', (x, turn) =>
      turn.stage.kind === 'final' ? `[FINAL]\n${x.name} 定稿` : `${x.name} 的${turn.stage.kind}`)
    await run()
    expect(log.posts.map((p) => [p.name, p.stage.kind, p.final])).toEqual([
      ['A', 'draft', false], ['B', 'review', false], ['C', 'final', true]
    ])
    expect(log.sent[1]!.turn.prompt).toContain('A 的draft')
    expect(log.sent[2]!.turn.prompt).toContain('B 的review')
    expect(log.maxConcurrent).toBe(1)
  })
  it('初稿失败由下一位顶上出初稿', async () => {
    const members = [m('A'), m('B'), m('C')]
    const { run, log } = harness({ workflow: 'review', members }, '写', (x) => {
      if (x.name === 'A') throw new Error('x')
      return x.name
    })
    await run()
    expect(log.failed).toEqual(['A'])
    expect(log.posts.map((p) => [p.name, p.stage.kind])).toEqual([['B', 'draft'], ['C', 'final']])
  })
  it('长前稿打成 review-stage-N.md 附件', async () => {
    const members = [m('A'), m('B')]
    const { run, log } = harness({ workflow: 'review', members }, '写', (x) => x.name === 'A' ? '长'.repeat(1500) : 'ok')
    await run()
    expect(log.sent[1]!.turn.attachments?.map((f) => f.name)).toEqual(['review-stage-1.md'])
    expect(log.sent[1]!.turn.prompt).not.toContain('长'.repeat(1500))
  })
})

describe('接力', () => {
  it('按 @ 接力，visited 防绕圈，最多 N 跳，长回复只给开头和结尾（GOXF #80）', async () => {
    const members = [m('A'), m('B'), m('C'), m('D'), m('E')]
    const replies: Record<string, string> = {
      A: '@B @C 你们接着\n' + 'z'.repeat(2000) + '\n交付清单：大纲',
      B: '@A @D 回去', // A 已走过
      C: '@E 接', // 本跳只剩 1 个名额（D 已被 B 点）
      D: '@A @B @C 再来', // 第 2 跳 = 上限，不再接
      E: '完成'
    }
    const { run, log } = harness({ workflow: 'relay', members, relayHops: 2 }, '@A 开始', (x) => replies[x.name]!)
    await run()
    expect(log.posts.map((p) => [p.name, p.stage.index])).toEqual([['A', 0], ['B', 1], ['C', 1], ['D', 2], ['E', 2]])
    const toB = log.sent.find((s) => s.name === 'B')!.turn.prompt
    expect(toB).toContain('@A 把任务接力给你')
    expect(toB).not.toContain('z'.repeat(1700))
    expect(toB).toContain('中间省略')
    expect(toB).toContain('交付清单：大纲')
    expect(log.sent.find((s) => s.name === 'D')!.turn.prompt).toContain('最后一棒')
  })
  it('[FINAL] 结束接力', async () => {
    const members = [m('A'), m('B')]
    const { run, log } = harness({ workflow: 'relay', members }, '开始', () => '[FINAL]\n@B 不用了')
    await run()
    expect(log.posts).toEqual([expect.objectContaining({ name: 'A', final: true })])
  })
  it('缺省 2 跳', async () => {
    const members = ['A', 'B', 'C', 'D'].map((x) => m(x))
    const next: Record<string, string> = { A: '@B', B: '@C', C: '@D', D: 'end' }
    const { run, log } = harness({ workflow: 'relay', members }, '开始', (x) => next[x.name]!)
    await run()
    expect(log.posts.map((p) => p.name)).toEqual(['A', 'B', 'C'])
  })
})

it('default 模式什么都不做', async () => {
  const { run, log } = harness({ members: [m('A')] }, 'hi', () => 'x')
  await run()
  expect(log.sent).toEqual([])
})

describe('GOXF #76 评审返工与复验', () => {
  const members = [m('A'), m('B'), m('C')]
  it('不通过 → 作者改 → 同一审阅者复验通过 → 定稿', async () => {
    let rechecks = 0
    const { run, log } = harness({ workflow: 'review', members }, '写介绍', (member, turn) => {
      if (turn.stage.kind === 'review') return '第 2 段日期错了\n结论：不通过'
      if (turn.stage.kind === 'recheck') { rechecks++; return '改好了\n结论：通过' }
      if (turn.stage.kind === 'repair') return '新稿：日期已改'
      return `${member.name} 的稿`
    })
    await run()
    expect(log.sent.map((s) => `${s.name}:${s.turn.stage.kind}`)).toEqual(['A:draft', 'B:review', 'A:repair', 'B:recheck', 'C:final'])
    expect(rechecks).toBe(1)
    expect(log.sent[2]!.turn.prompt).toContain('第 2 段日期错了')
    expect(log.sent[4]!.turn.prompt).toContain('新稿：日期已改')
    expect(log.errors).toEqual([])
  })
  it('连续两次不通过：带意见进入定稿并提示；返工不占轮数上限', async () => {
    const { run, log } = harness({ workflow: 'review', members, limit: 3 }, '写介绍', (member, turn) =>
      turn.stage.kind === 'review' || turn.stage.kind === 'recheck' ? '还是不对\n**结论：不通过**' : `${member.name} 的稿`)
    await run()
    expect(log.sent.map((s) => `${s.name}:${s.turn.stage.kind}`)).toEqual(
      ['A:draft', 'B:review', 'A:repair', 'B:recheck', 'A:repair', 'B:recheck', 'C:final'])
    expect(log.errors).toEqual(['提示：审阅 #1 返工 2 次仍未通过，已带意见继续。'])
  })
  it('没有结论行：按通过处理（提示在气泡上，群里不加行）', async () => {
    const { run, log } = harness({ workflow: 'review', members }, '写介绍', (member) => `${member.name} 的意见`)
    await run()
    expect(log.sent.map((s) => s.turn.stage.kind)).toEqual(['draft', 'review', 'final'])
    expect(log.errors).toEqual([])
  })
})
