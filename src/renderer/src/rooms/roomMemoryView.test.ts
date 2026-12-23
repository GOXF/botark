import { describe, expect, it } from 'vitest'
import type { CollabRoom, RoomMember, RoomMessage } from './model'
import { memoryCallLabel, runRoomMemoryQuery } from './roomMemory'
import {
  decisionAuthor, decisionLine, decisionSummary, decisionTime, formatStateSections, isMemoryQueryMessage, memoryQueryLabel,
  memoryUpdatedAt, parseStateSections, recentDecisions, updatedTag
} from './roomMemoryView'
import { recordDecisionFromMessage, saveRoomMemoryEdit } from './roomContextStore'
import { useRooms } from './roomStore'

const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi).getTime()

describe('群状态三段', () => {
  it('拆出目标、已定、待办，其余放 other', () => {
    const s = parseStateSections('先说一句\n目标：12 月 9 日前上线\n已定：写北京时间\n回滚三步\n待办: @运维 确认窗口')
    expect(s).toEqual({ goal: '12 月 9 日前上线', decided: '写北京时间\n回滚三步', todo: '@运维 确认窗口', other: '先说一句' })
  })
  it('「当前结论」算已定；带 Markdown 标题记号也认', () => {
    expect(parseStateSections('## 当前结论：用 SQLite').decided).toBe('用 SQLite')
    expect(parseStateSections('- 目标：登录页').goal).toBe('登录页')
  })
  it('写回一段文字，空段不写，能再拆回来', () => {
    const text = formatStateSections({ goal: '上线', decided: '', todo: 'A\nB', other: '备注' })
    expect(text).toBe('备注\n目标：上线\n待办：A\nB')
    expect(parseStateSections(text)).toEqual({ goal: '上线', decided: '', todo: 'A\nB', other: '备注' })
    expect(formatStateSections({})).toBe('')
  })
  it('没有状态卡 → 全空', () => {
    expect(parseStateSections(undefined)).toEqual({ goal: '', decided: '', todo: '', other: '' })
  })
})

describe('决定', () => {
  it('摘要去掉 [FINAL] 和 Markdown，压成一行，超长截断', () => {
    expect(decisionSummary('[FINAL]\n## 结论\n那就**改用灰度发布**，先放 `10%`。')).toBe('结论 那就改用灰度发布，先放 10%。')
    expect([...decisionSummary('长'.repeat(300))].length).toBe(120)
    expect(decisionSummary('   ')).toBe('')
  })
  it('谁：成员记名字，用户记「我」', () => {
    expect(decisionAuthor({ author: '码农', authorBotId: 'b1' })).toBe('码农')
    expect(decisionAuthor({ author: 'User' })).toBe('我')
  })
  it('行格式「12-05 14:40 摘要（@谁）」', () => {
    const t = at(2026, 12, 5, 14, 40)
    expect(decisionTime(t)).toBe('12-05 14:40')
    expect(decisionLine({ text: '改用灰度发布', at: t, by: '码农' })).toBe('12-05 14:40 改用灰度发布（@码农）')
    expect(decisionLine({ text: '说明由 @文案 负责', at: t, by: '我' })).toBe('12-05 14:40 说明由 @文案 负责（我）')
    expect(decisionLine({ text: '旧数据', at: 0 })).toBe('旧数据')
  })
  it('最近决定新的在前，最多 5 条；已更新时间取最晚', () => {
    const decisions = Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, text: `决定${i}`, at: i + 10 }))
    expect(recentDecisions({ recordedDecisions: decisions }).map((d) => d.id)).toEqual(['d6', 'd5', 'd4', 'd3', 'd2'])
    expect(memoryUpdatedAt({ state: { text: 'x', updatedAt: 99 }, recordedDecisions: decisions })).toBe(99)
    expect(memoryUpdatedAt(undefined)).toBe(0)
  })
  it('「已更新 HH:mm」，不是今天带日期', () => {
    const now = at(2026, 12, 5, 16, 0)
    expect(updatedTag(at(2026, 12, 5, 14, 52), now)).toBe('已更新 14:52')
    expect(updatedTag(at(2026, 12, 4, 9, 5), now)).toBe('已更新 12-04 09:05')
    expect(updatedTag(0, now)).toBeUndefined()
  })
})

describe('查群记忆的灰字', () => {
  const room = {
    messages: [{ id: 'm1', author: 'User', text: '发布时间定在 12 月 9 日' }, { id: 'm2', author: 'A', authorBotId: 'a', text: '发布时间写北京时间' }],
    memory: { recordedDecisions: [{ id: 'd1', text: '时间写北京时间', at: 1 }] }
  } as Pick<CollabRoom, 'messages' | 'memory'>
  const member = { name: '审稿' } as RoomMember
  it('按效果图写「@审稿 查了群记忆：「发布时间」· 2 条」', () => {
    expect(runRoomMemoryQuery(room, 'room_memory.search', { query: '发布时间' }).count).toBe(3) // 两条消息 + 一条决定
    const found = runRoomMemoryQuery({ ...room, memory: undefined }, 'room_memory.search', { query: '发布时间' })
    expect(found.count).toBe(2)
    expect(memoryCallLabel(member, 'room_memory.search', { query: '发布时间' }, found.count)).toBe('@审稿 查了群记忆：「发布时间」· 2 条')
  })
  it('其他查询与失败', () => {
    expect(runRoomMemoryQuery(room, 'room_memory.decisions', {}).count).toBe(1)
    expect(runRoomMemoryQuery(room, 'room_memory.state', {}).count).toBe(0)
    expect(runRoomMemoryQuery(room, 'room_memory.messages', { from: 1, to: 2 }).count).toBe(2)
    expect(memoryCallLabel(member, 'room_memory.decisions', {}, 1)).toBe('@审稿 查了群记忆：最近决定 · 1 条')
    expect(memoryCallLabel(member, 'room_memory.messages', { from: 3, to: 5 }, 3)).toBe('@审稿 查了群记忆：原文 #3–#5 · 3 条')
    expect(memoryCallLabel(member, 'room_memory.search', { query: 'x' })).toBe('@审稿 查了群记忆：「x」')
  })
  it('认出结果消息并取出说明', () => {
    const m: RoomMessage = { id: 't', author: 'Tool', text: '…', privateTo: 'a', references: [{ label: 'Requested tool', text: '@A 查了群记忆：「x」· 1 条' }] }
    expect(isMemoryQueryMessage(m)).toBe(true)
    expect(isMemoryQueryMessage({ ...m, privateTo: undefined })).toBe(false)
    expect(memoryQueryLabel(m)).toBe('@A 查了群记忆：「x」· 1 条')
  })
})

describe('记为决定、编辑保存（写回 room.memory）', () => {
  const base = (): CollabRoom => ({
    id: 'r1', title: '群', mode: 'auto', limit: 8, brief: '', members: [],
    messages: [
      { id: 'm1', author: '码农', authorBotId: 'b1', text: '那就改用灰度发布，先放 10%。' },
      { id: 'm2', author: 'BotArk', notice: true, text: '提示' }
    ],
    // 旧 GOXF 格式（decisions = 记为决定）：读入时迁到 recordedDecisions。
    memory: { state: { text: '目标：上线', updatedAt: 1 }, decisions: [{ id: 'd0', text: '旧决定', at: 1 }] } as unknown as CollabRoom['memory']
  })
  const roomNow = () => useRooms.getState().rooms[0]!
  it('追加摘要、作者和来源；同一条只记一次；提示消息不记', () => {
    useRooms.setState({ rooms: [base()] })
    expect(recordDecisionFromMessage('r1', 'm1', 50)).toBe('added')
    const d = roomNow().memory!.recordedDecisions!.at(-1)!
    expect(d).toMatchObject({ text: '那就改用灰度发布，先放 10%。', by: '码农', sourceId: 'm1', at: 50 })
    expect(recordDecisionFromMessage('r1', 'm1')).toBe('exists')
    expect(recordDecisionFromMessage('r1', 'm2')).toBe('empty')
    expect(roomNow().memory!.recordedDecisions!.length).toBe(2)
  })
  it('编辑保存：覆盖状态卡、删除勾掉的决定；文字没变时不改更新时间', () => {
    useRooms.setState({ rooms: [base()] })
    saveRoomMemoryEdit('r1', '目标：上线', [], 77)
    expect(roomNow().memory!.state!.updatedAt).toBe(1)
    saveRoomMemoryEdit('r1', '目标：上线\n待办：@运维 确认窗口', ['d0'], 88)
    expect(roomNow().memory).toMatchObject({ state: { text: '目标：上线\n待办：@运维 确认窗口', updatedAt: 88 } })
    expect(roomNow().memory!.recordedDecisions).toBeUndefined()
    saveRoomMemoryEdit('r1', '', [], 99)
    expect(roomNow().memory).toBeUndefined()
  })
})
