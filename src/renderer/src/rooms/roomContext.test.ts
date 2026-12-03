import { afterEach, describe, expect, it, vi } from 'vitest'
import { adapterRegistry } from '@adapters/registry'
import type { IncomingMessage, OutgoingMessage, PlatformAdapter, SendReceipt } from '@adapters/types'
import type { Bot } from '@/types'
import { useBotStore } from '@/store/botStore'
import { freshRoomSession, turnPrompt, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import {
  distillTargets,
  distillToContext,
  needsRoomContext,
  neutralizeSharedContext,
  normalizeMemberRoles,
  normalizeSharedContext,
  normalizeSharedSkills,
  roomContextBlock,
  roomContextFingerprint,
  SHARED_CONTEXT_LIMIT,
  SKILL_PROMPT_LIMIT,
  skillLines,
  startNewTopicRoom,
  topicStartIndex,
  withRoomContext
} from './roomContext'
import { distillToContext as distillAction, setMemberRole, setSharedContext, setSharedSkills, startNewTopic } from './roomContextStore'
import { stopRoom, submitBrief, useRooms } from './roomStore'

const member = (name: string, extra: Partial<RoomMember> = {}): RoomMember =>
  ({ name, botId: name, platform: 'dot', accountId: `acc-${name}`, cursor: 0, ...extra })
const msg = (id: string, extra: Partial<RoomMessage> = {}): RoomMessage => ({ id, author: 'User', text: id, ...extra })
const baseRoom = (extra: Partial<CollabRoom> = {}): CollabRoom => ({
  id: 'r', title: 'Review', brief: '', mode: 'manual', limit: 6, members: [member('A'), member('B')], messages: [], ...extra
})

describe('指纹', () => {
  const room = baseRoom({
    sharedContext: '项目用 Electron。',
    sharedSkills: [{ id: 's1', name: '简短', content: '先给结论', enabled: true }, { id: 's2', name: '停用', content: 'x', enabled: false }],
    memberRoles: { A: '安全审查' }
  })

  it('没有任何背景时为空，不注入', () => {
    expect(roomContextFingerprint(baseRoom(), 'A', 's')).toBe('')
    expect(needsRoomContext(baseRoom(), member('A', { cursor: 5 }), 's')).toBe(false)
    expect(withRoomContext('P', baseRoom(), member('A'), 's', false)).toBe('P')
  })

  it('背景、启用的技能、该成员角色、会话变了指纹才变', () => {
    const fp = roomContextFingerprint(room, 'A', 's')
    expect(fp).toBeTruthy()
    expect(roomContextFingerprint(room, 'A', 's')).toBe(fp)
    expect(roomContextFingerprint({ ...room, sharedContext: '改了' }, 'A', 's')).not.toBe(fp)
    expect(roomContextFingerprint({ ...room, memberRoles: { A: '性能' } }, 'A', 's')).not.toBe(fp)
    expect(roomContextFingerprint(room, 'A', 'other-session')).not.toBe(fp)
    // 停用技能的内容、别人的角色不影响
    const skills = [room.sharedSkills![0]!, { ...room.sharedSkills![1]!, content: 'y' }]
    expect(roomContextFingerprint({ ...room, sharedSkills: skills }, 'A', 's')).toBe(fp)
    expect(roomContextFingerprint({ ...room, memberRoles: { A: '安全审查', B: '文案' } }, 'A', 's')).toBe(fp)
  })

  it('指纹不变且会话在用时不重复注入；指纹变或 cursor=0 时整段注入', () => {
    const fp = roomContextFingerprint(room, 'A', 's')
    const synced = member('A', { cursor: 4, sessionId: 's', contextFingerprint: fp })
    expect(withRoomContext('PROMPT', room, synced, 's', false)).toBe('PROMPT')
    const changed = withRoomContext('PROMPT', { ...room, sharedContext: '新背景' }, synced, 's', false)
    expect(changed).toContain('新背景')
    expect(changed.endsWith('\n\nPROMPT')).toBe(true)
    // 会话重置：cursor 归零（即便指纹相同）
    expect(withRoomContext('PROMPT', room, { ...synced, cursor: 0 }, 's', false)).toContain('群共享背景')
    // 会话换了
    expect(withRoomContext('PROMPT', room, synced, 's2', false)).toContain('安全审查')
  })

  it('注入内容：角色、背景、只含启用的技能', () => {
    const block = roomContextBlock(room, 'A', false)
    expect(block).toContain('你在本群的视角：安全审查')
    expect(block).toContain('项目用 Electron。')
    expect(block).toContain('【简短】先给结论')
    expect(block).not.toContain('【停用】')
    expect(roomContextBlock(room, 'B', false)).not.toContain('视角')
  })

  it('Hark 成员用中性措辞，去掉群聊痕迹', () => {
    const ctx = '[本轮结论 · 2026-12-03 10:40]\n- @Claude: 用 SQLite\n普通一行'
    const block = roomContextBlock({ ...room, sharedContext: ctx }, 'A', true)
    expect(block).toContain('请从「安全审查」的角度回答。')
    expect(block).toContain('背景要点（2026-12-03 10:40）：\n- 用 SQLite\n普通一行')
    expect(block).not.toMatch(/群|成员|@Claude|本轮结论/)
    expect(neutralizeSharedContext('[本轮结论]')).toBe('背景要点：')
  })
})

describe('截断与规范化', () => {
  it('技能总长约 4000 字封顶：放不下的整条省略，首条过长截断', () => {
    const big = (id: string, n: number) => ({ id, name: id, content: 'x'.repeat(n), enabled: true })
    const { lines, omitted } = skillLines([big('a', 2500), big('b', 2500), big('c', 100)])
    expect(lines).toHaveLength(2)
    expect(omitted).toBe(1)
    expect(lines.join('\n').length).toBeLessThanOrEqual(SKILL_PROMPT_LIMIT)
    const one = skillLines([big('a', 9000)])
    expect(one.lines[0]!.length).toBe(SKILL_PROMPT_LIMIT)
    const block = roomContextBlock({ sharedSkills: [big('a', 2500), big('b', 2500)] }, 'A', false)
    expect(block).toContain('另有 1 条因长度省略')
  })

  it('群背景 8000 字上限，保留最新部分', () => {
    const text = 'old\n' + 'y'.repeat(SHARED_CONTEXT_LIMIT) + '\nnewest'
    const kept = normalizeSharedContext(text)!
    expect(kept.length).toBeLessThanOrEqual(SHARED_CONTEXT_LIMIT)
    expect(kept.endsWith('newest')).toBe(true)
    expect(kept.startsWith('old')).toBe(false)
    expect(normalizeSharedContext('   ')).toBeUndefined()
    expect(normalizeSharedContext(42)).toBeUndefined()
  })

  it('技能、角色规范化（向后兼容旧数据）', () => {
    expect(normalizeSharedSkills(undefined)).toBeUndefined()
    expect(normalizeSharedSkills([{ id: 'a', name: 'n', content: 'c' }, { id: 'a', name: 'dup', content: 'c' }, { id: '', name: 'x' }, null]))
      .toEqual([{ id: 'a', name: 'n', content: 'c', enabled: true }])
    expect(normalizeMemberRoles({ A: '  安全  审查 ', B: '', C: 3 })).toEqual({ A: '安全 审查' })
    expect(normalizeMemberRoles({ A: 'x', Z: 'y' }, [member('A')])).toEqual({ A: 'x' })
  })
})

describe('沉淀本轮结论', () => {
  it('默认取 [FINAL]，否则取最近一轮成员回复', () => {
    const messages = [msg('u1'), msg('a1', { author: 'A', authorBotId: 'A' }), msg('u2'),
      msg('a2', { author: 'A', authorBotId: 'A' }), msg('n', { author: 'BotArk', notice: true }), msg('b2', { author: 'B', authorBotId: 'B' })]
    expect(distillTargets({ messages }).map((m) => m.id)).toEqual(['a2', 'b2'])
    expect(distillTargets({ messages, finalId: 'a1' }).map((m) => m.id)).toEqual(['a1'])
  })

  it('摘要追加到群背景末尾，去掉 [FINAL]，超 8000 字从最旧截掉', () => {
    const next = distillToContext('已有背景', [msg('f', { author: 'Claude', text: '[FINAL]\n结论：用  SQLite' })], '2026-12-03 10:40')
    expect(next).toBe('已有背景\n\n[本轮结论 · 2026-12-03 10:40]\n- @Claude: 结论：用 SQLite')
    const long = 'OLDEST\n' + 'z'.repeat(SHARED_CONTEXT_LIMIT - 10)
    const trimmed = distillToContext(long, [msg('f', { author: 'A', text: '最新结论' })])
    expect(trimmed.length).toBeLessThanOrEqual(SHARED_CONTEXT_LIMIT)
    expect(trimmed.endsWith('- @A: 最新结论')).toBe(true)
    expect(trimmed).not.toContain('OLDEST')
    expect(distillToContext('原样', [msg('e', { text: '  ' })])).toBe('原样')
  })
})

describe('新话题', () => {
  it('成员会话、cursor、指纹全部重置，并记下话题起点', () => {
    const room = baseRoom({
      brief: '旧需求', finalId: 'a1', messages: [msg('u1'), msg('a1', { authorBotId: 'A', author: 'A' })],
      members: [member('A', { cursor: 2, sessionId: 's', contextFingerprint: 'fp' }), member('H', { platform: 'hermes', cursor: 2, hermesSessionKey: 'k' })]
    })
    const marker = msg('topic', { author: 'BotArk', notice: true })
    const next = startNewTopicRoom(room, freshRoomSession, marker)
    expect(next.members.map((m) => [m.cursor, m.sessionId, m.contextFingerprint])).toEqual([[0, undefined, undefined], [0, undefined, undefined]])
    expect(next.members[1]!.hermesSessionKey).toMatch(/^hermes/)
    expect(next.members[1]!.hermesSessionKey).not.toBe('k')
    expect(next.brief).toBe('')
    expect(next.finalId).toBeUndefined()
    expect(topicStartIndex(next)).toBe(3)
    // 下一轮：背景重新注入，旧话题消息不再进提示词
    const withCtx = { ...next, sharedContext: '群背景X', messages: [...next.messages, msg('新问题')] }
    const a = withCtx.members[0]!
    const prompt = withRoomContext(turnPrompt(withCtx, a), withCtx, a, undefined, false)
    expect(prompt).toContain('群背景X')
    expect(prompt).toContain('新问题')
    expect(prompt).not.toContain('[User] u1')
    expect(prompt).not.toContain('旧需求')
  })
})

describe('store 动作与发送挂钩', () => {
  afterEach(() => {
    for (const room of useRooms.getState().rooms) stopRoom(room.id)
    vi.restoreAllMocks()
  })

  function fixture(room: CollabRoom) {
    useRooms.setState({ rooms: [room], speakers: {}, errors: {}, slackDestinations: {} })
    useBotStore.setState({ bots: room.members.map((m) => ({
      id: m.botId, name: m.name, platformId: m.platform, accountIds: [m.accountId], activeAccountId: m.accountId
    } as Bot)) })
    const sent: string[] = []
    let emit!: (m: IncomingMessage) => void
    vi.spyOn(adapterRegistry, 'get').mockReturnValue({
      getStatus: () => 'online',
      onMessage: (listener: typeof emit) => { emit = listener; return () => {} },
      sendMessage: async (m: OutgoingMessage): Promise<SendReceipt> => {
        sent.push(m.text)
        emit({ ...m, id: `reply-${sent.length}`, text: `[FINAL]\n回复${sent.length}`, createdAt: 1 } as IncomingMessage)
        return { messageId: 'receipt', acceptedAt: 1, sessionId: 'sess-A' }
      }
    } as unknown as PlatformAdapter)
    return sent
  }
  const room = () => useRooms.getState().rooms[0]!

  it('第一轮注入背景并记指纹，第二轮不重复，改背景后再注入；新话题后重发', async () => {
    const sent = fixture(baseRoom({ members: [member('A')] }))
    setSharedContext('r', '背景一')
    setMemberRole('r', 'A', '安全审查')
    setMemberRole('r', 'ghost', '无效')
    setSharedSkills('r', [{ id: 's', name: '简短', content: '先给结论', enabled: true }])
    expect(room().memberRoles).toEqual({ A: '安全审查' })

    await submitBrief('r', '@A 第一问')
    expect(sent[0]).toContain('背景一')
    expect(sent[0]).toContain('安全审查')
    expect(room().members[0]!.contextFingerprint).toBe(roomContextFingerprint(room(), 'A', 'sess-A'))

    await submitBrief('r', '@A 第二问')
    expect(sent[1]).not.toContain('背景一')

    setSharedContext('r', '背景二')
    await submitBrief('r', '@A 第三问')
    expect(sent[2]).toContain('背景二')

    expect(distillAction('r', undefined, new Date(2026, 11, 3, 10, 40))).toBe(1)
    expect(room().sharedContext).toContain('[本轮结论 · 2026-12-03 10:40]\n- @A: 回复3')

    startNewTopic('r')
    expect(room().members[0]).toMatchObject({ cursor: 0, sessionId: undefined, contextFingerprint: undefined })
    await submitBrief('r', '@A 新话题的问题')
    expect(sent[3]).toContain('背景二')
    expect(sent[3]).not.toContain('第一问')
  })
})
