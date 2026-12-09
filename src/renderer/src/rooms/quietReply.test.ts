import { describe, expect, it } from 'vitest'
import { quietAllowed, turnPrompt, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import { QUIET_LINE, QUIET_MARKER, busyLine, busyMembers, isQuietReply, stripQuietMarker } from './quietReply'
import { routeLineText } from './roomCoordinator'
import { parallelPrompt, relayPrompt } from './roomWorkflow'
import { runRoomWorkflow, type WorkflowDeps } from './roomWorkflowRun'

const m = (name: string, platform: RoomMember['platform'] = 'dot'): RoomMember =>
  ({ botId: name, name, accountId: name, platform, cursor: 0 })
const [A, B, C] = [m('Alpha'), m('Beta'), m('Gamma')]
const H = m('Harky', 'hark')
const room = (extra: Partial<CollabRoom> = {}): CollabRoom =>
  ({ id: 'r', title: '群', brief: '', messages: [], mode: 'auto', limit: 8, members: [A, B, C, H], ...extra })
const human = (text: string, extra: Partial<RoomMessage> = {}): RoomMessage => ({ id: 'h', author: 'User', text, ...extra })
const botPost = (from: RoomMember, text: string): RoomMessage => ({ id: 'p', author: from.name, authorBotId: from.botId, text })

describe('GOXF 静默：判定', () => {
  it('整条只有标记（空白、大小写、全角括号容错）', () => {
    for (const t of ['[[NO_REPLY]]', '  [[no_reply]]\n', '【【NO_REPLY】】', '［［NO_REPLY］］', '[[ NO_REPLY ]]', '[[NO_REPLY]] [[NO_REPLY]]']) {
      expect(isQuietReply(t), t).toBe(true)
    }
  })
  it('夹带正文、空串、相近写法都不算静默', () => {
    for (const t of ['', '   ', '我补充一点 [[NO_REPLY]]', 'NO_REPLY', '[NO_REPLY]', '[[NO-REPLY]]']) {
      expect(isQuietReply(t), t).toBe(false)
    }
  })
  it('夹带的标记去掉后照常发；没有标记原样返回', () => {
    expect(stripQuietMarker('[[NO_REPLY]] 其实有一点：要加测试')).toBe('其实有一点：要加测试')
    expect(stripQuietMarker('结论如下\n\n【【no_reply】】\n\n第二段')).toBe('结论如下\n\n第二段')
    expect(stripQuietMarker('  原文 不动  ')).toBe('  原文 不动  ')
    expect(stripQuietMarker(QUIET_MARKER)).toBe('')
  })
  it('「谁来答」行写明没有补充', () => {
    expect(routeLineText({ botId: 'Beta', name: 'Beta', seat: 'member', reason: 'quiet' })).toBe('@Beta 没有补充')
  })
})

describe('GOXF 静默：谁能拿到这句', () => {
  it('默认调度一律不给（@所有人 在默认调度里只叫起一位，静默会让整轮没人答）', () => {
    const r = room()
    expect(quietAllowed(r, B, human('@Beta 看看这个'))).toBe(false)
    expect(quietAllowed(r, B, human('看看这个', { references: [{ label: 'x', text: 'y', fromBotId: 'Beta' }] }))).toBe(false)
    expect(quietAllowed(r, B, human('@所有人 有补充吗'))).toBe(false)
    expect(quietAllowed(r, B, human('大家看看这个'))).toBe(false)
    expect(quietAllowed(r, B, botPost(A, '@Beta 有补充吗'))).toBe(false)
    expect(turnPrompt(r, B, human('@Beta 看看这个'))).not.toContain(QUIET_LINE)
    expect(turnPrompt(r, B, botPost(A, '@Beta 有补充吗'))).not.toContain(QUIET_LINE)
    expect(turnPrompt(r, B, human('@所有人 有补充吗'))).not.toContain(QUIET_LINE)
  })
  it('总控、Hark、工具结果、提示、自己的消息都不给', () => {
    const r = room({ coordinatorId: 'Alpha' })
    expect(quietAllowed(r, A, botPost(B, '做完了'))).toBe(false)
    expect(turnPrompt(r, A, botPost(B, '做完了'))).not.toContain(QUIET_LINE)
    expect(quietAllowed(room(), H, botPost(A, '@Harky 看看'))).toBe(false)
    expect(turnPrompt(room(), H, botPost(A, '@Harky 看看'))).not.toContain(QUIET_LINE)
    expect(quietAllowed(room(), B, { id: 't', author: 'Tool', text: 'ok' })).toBe(false)
    expect(quietAllowed(room(), B, { id: 'n', author: 'BotArk', notice: true, text: 'x' })).toBe(false)
    expect(quietAllowed(room(), B, botPost(B, '我自己'))).toBe(false)
    expect(quietAllowed(room(), B, undefined)).toBe(false)
  })
  it('并行按 quiet 给；接力每一棒都不给', () => {
    const base = { roomTitle: '群', member: A, roster: [A, B], brief: '需求' }
    expect(parallelPrompt({ ...base, quiet: true })).toContain(QUIET_LINE)
    expect(parallelPrompt(base)).not.toContain(QUIET_LINE)
    expect(relayPrompt({ ...base, quiet: true, hop: 1, maxHops: 2, visitedNames: [] })).not.toContain(QUIET_LINE)
    expect(relayPrompt({ ...base, quiet: true, hop: 2, maxHops: 2, visitedNames: [] })).not.toContain(QUIET_LINE)
  })
})

describe('GOXF 静默：工作流', () => {
  function harness(workflow: CollabRoom['workflow'], trigger: string, respond: (member: RoomMember) => string) {
    const full = room({ workflow, members: [A, B, C] })
    const log = { prompts: {} as Record<string, string>, posts: [] as string[], quiet: [] as string[], failed: [] as string[], errors: [] as string[] }
    const deps: WorkflowDeps = {
      signal: new AbortController().signal,
      trigger: human(trigger),
      room: () => full,
      isOnline: () => true,
      lockKey: (x) => x.accountId,
      claimTurn: () => true,
      ask: async (member, turn) => { log.prompts[member.name] = turn.prompt; return { text: respond(member) } },
      post: (member) => { log.posts.push(member.name) },
      fail: (member) => { log.failed.push(member.name) },
      setError: (t) => { log.errors.push(t) },
      quiet: (member) => { log.quiet.push(member.name) }
    }
    return { run: () => runRoomWorkflow(deps), log }
  }
  it('并行 @全体：没补充的不发、不算失败；被 @ 的人提示词不含静默句', async () => {
    const { run, log } = harness('parallel', '@所有人 有补充吗', (x) => x.name === 'Alpha' ? '我有一点补充' : '【【NO_REPLY】】')
    await run()
    expect(log.posts).toEqual(['Alpha'])
    expect(log.quiet.sort()).toEqual(['Beta', 'Gamma'])
    expect(log.failed).toEqual([])
    expect(log.prompts['Beta']).toContain(QUIET_LINE)
    const named = harness('parallel', '@Beta 有补充吗', () => '好的')
    await named.run()
    expect(named.log.prompts['Beta']).not.toContain(QUIET_LINE)
  })
  it('评审各阶段不给静默句', async () => {
    const { run, log } = harness('review', '写个方案', (x) => `${x.name} 的稿`)
    await run()
    expect(Object.values(log.prompts).some((p) => p.includes(QUIET_LINE))).toBe(false)
  })
})

describe('GOXF 谁在忙', () => {
  it('回复中在前、排队在后，去掉自己并去重；没人忙不加这一行', () => {
    const busy = busyMembers(A, [A, B], [C, B])
    expect(busy).toEqual([{ name: 'Beta', state: 'replying' }, { name: 'Gamma', state: 'queued' }])
    expect(busyLine(busy)).toBe('正在忙：@Beta（回复中）、@Gamma（排队）。不要再 @ 正在忙的成员，除非要给他追加新任务。')
    expect(busyLine(busyMembers(A, [A], []))).toBe('')
  })
})
