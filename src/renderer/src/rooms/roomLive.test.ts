import { describe, expect, it } from 'vitest'
import type { AdapterEvent, AdapterListener } from '@adapters/types'
import { memberStatus } from './memberStatus'
import { mergePart, trackRoomTurn, useRoomLive } from './roomLive'

function fakeAdapter() {
  let listener: AdapterListener | undefined
  return {
    adapter: { subscribe: (l: AdapterListener) => { listener = l; return () => { listener = undefined } } },
    emit: (e: AdapterEvent) => listener?.(e)
  }
}

describe('room live status (v24)', () => {
  it('keeps the longer part per message and joins messages', () => {
    const parts = new Map<string, string>()
    expect(mergePart(parts, 'a', '好，我来')).toBe('好，我来')
    expect(mergePart(parts, 'a', '好，我来查。')).toBe('好，我来查。')
    expect(mergePart(parts, 'a', '好')).toBe('好，我来查。')
    expect(mergePart(parts, 'b', '第二条')).toBe('好，我来查。\n\n第二条')
  })

  it('follows only its own turn and session', () => {
    const { adapter, emit } = fakeAdapter()
    let session: string | undefined = 's1'
    const stop = trackRoomTurn('r1', adapter, 'acc', 'turn-1', () => session)
    emit({ type: 'message_delta', conversationId: 'turn-1', accountId: 'acc', messageId: 'm', text: '正在拉代码' })
    emit({ type: 'message_delta', conversationId: 'other', accountId: 'acc', messageId: 'x', text: '别的' })
    emit({ type: 'activity', accountId: 'acc', sessionId: 's1', activity: { code: 'thinking', text: '正在检查代码仓库。', emoji: null, busy: true, agentId: null, subagents: 0 } })
    emit({ type: 'activity', accountId: 'acc', sessionId: 's2', activity: { code: 'thinking', text: '另一个项目', emoji: null, busy: true, agentId: null, subagents: 0 } })
    expect(useRoomLive.getState().live.r1).toEqual({ text: '正在拉代码', line: '正在检查代码仓库。' })
    emit({ type: 'activity', accountId: 'acc', sessionId: 's1', activity: { code: 'idle', text: null, emoji: null, busy: false, agentId: null, subagents: 0 } })
    expect(useRoomLive.getState().live.r1?.line).toBeUndefined()
    emit({ type: 'activity', accountId: 'acc', sessionId: 's1', activity: { code: 'search', text: '正在搜索', emoji: '🔎', busy: true, agentId: null, subagents: 0 } })
    expect(useRoomLive.getState().live.r1).toMatchObject({ line: '正在搜索', emoji: '🔎' })
    stop()
    session = undefined
  })

  it('words each member state', () => {
    expect(memberStatus({ column: 'idle', speaking: true, roomLine: '正在检查代码仓库。' })).toEqual({ column: 'run', line: '正在检查代码仓库。' })
    expect(memberStatus({ column: 'run', speaking: false, workingTitles: ['售后核对'], workingCount: 1 }).line).toBe('正在做：售后核对')
    expect(memberStatus({ column: 'wait', speaking: false }).line).toBe('需要你处理')
    expect(memberStatus({ column: 'done', speaking: false, last: 'user: 好的' }).line).toBe('刚完成：好的')
    expect(memberStatus({ column: 'idle', speaking: false })).toEqual({ column: 'idle' })
  })
})
