import { describe, expect, it } from 'vitest'
import { harkLiveReading, HARK_BACKGROUND_LINE } from '@/components/hark/harkLiveReading'
import { museBrowserHint } from '@/components/muse/museBrowserHint'
import { harkLiveKey, memberHarkTargets, pickMemberLive } from './harkMemberLive'
import { memberStatus, workingLine } from './memberStatus'
import type { RoomMember } from './model'
import { activityRows, activityTitle } from './roomActivity'

const member = (botId: string, name = botId): RoomMember => ({ botId, accountId: `acc-${botId}`, platform: 'hark', name, cursor: 0 })

describe('Hark live line', () => {
  it('reads asks first, then the live line, then a quiet stream', () => {
    expect(harkLiveReading({ asks: [{ prompt: '输入验证码' }], live: { busy: true, text: '打开网页' } }))
      .toEqual({ kind: 'waiting', text: '需要你：输入验证码' })
    expect(harkLiveReading({ live: { busy: true, text: ' 打开网页 ' } })).toEqual({ kind: 'thinking', text: '打开网页' })
    expect(harkLiveReading({ live: { busy: false, text: '' } })).toEqual({ kind: 'settle' })
    expect(harkLiveReading({})).toEqual({ kind: 'none' })
  })

  it('watches the room session, then projects that need you, then working ones, capped', () => {
    expect(memberHarkTargets({
      sessionId: 's0',
      asks: { s2: 1, s9: 0 },
      working: { s1: { working: true }, s2: { working: true }, s3: { working: false }, s4: { working: true } }
    })).toEqual(['s0', 's2', 's1'])
    expect(memberHarkTargets({ working: { s1: { working: true } } })).toEqual(['s1'])
    expect(memberHarkTargets({})).toEqual([])
  })

  it('picks a project that needs you over a live line over the background line', () => {
    const live = {
      [harkLiveKey('a', 's1')]: { text: HARK_BACKGROUND_LINE, waiting: false },
      [harkLiveKey('a', 's2')]: { text: '正在跑测试', waiting: false },
      [harkLiveKey('a', 's3')]: { text: '需要你：确认登录', waiting: true },
      [harkLiveKey('b', 's3')]: { text: '别的账号', waiting: false }
    }
    expect(pickMemberLive(live, 'a', ['s1', 's2', 's3'])?.text).toBe('需要你：确认登录')
    expect(pickMemberLive(live, 'a', ['s1', 's2'])?.text).toBe('正在跑测试')
    expect(pickMemberLive(live, 'a', ['s1'])?.text).toBe(HARK_BACKGROUND_LINE)
    expect(pickMemberLive(live, 'a', [])).toBeUndefined()
  })
})

describe('member status line', () => {
  it('never shows project ids', () => {
    expect(workingLine(['售后核对'], 1)).toBe('正在做：售后核对')
    expect(workingLine([], 2)).toBe('工作中 · 2 个项目')
    expect(workingLine(undefined, 0)).toBe('工作中…')
    expect(memberStatus({ column: 'run', speaking: false, workingTitles: [], workingCount: 1 }).line).toBe('工作中 · 1 个项目')
  })

  it('lets Hark’s own line lead', () => {
    expect(memberStatus({ column: 'run', speaking: false, hark: { text: '需要你：输入验证码', waiting: true } }))
      .toEqual({ column: 'wait', line: '需要你：输入验证码' })
    expect(memberStatus({ column: 'idle', speaking: false, hark: { text: '正在跑测试', waiting: false } }))
      .toEqual({ column: 'run', line: '正在跑测试' })
    expect(memberStatus({ column: 'run', speaking: false, activity: '旧的', hark: { text: '新的', waiting: false } }).line).toBe('新的')
    expect(memberStatus({ column: 'fail', speaking: false, hark: { text: '正在跑测试', waiting: false } }).column).toBe('fail')
  })
})

describe('成员动态 strip', () => {
  it('lists non-idle members, needs-you first, and counts them', () => {
    const members = [member('a'), member('b'), member('c'), member('d')]
    const rows = activityRows(members, {
      a: { column: 'run', line: '跑测试' },
      b: { column: 'idle' },
      c: { column: 'wait', line: '需要你：验证码' },
      d: { column: 'run', line: '写文档' }
    })
    expect(rows.map((r) => r.member.botId)).toEqual(['c', 'a', 'd'])
    expect(activityTitle(rows)).toBe('成员动态 · 2 位在忙 · 1 位等你')
    expect(activityTitle(rows.filter((r) => r.status.column === 'run'))).toBe('成员动态 · 2 位在忙')
    expect(activityRows(members, { b: { column: 'idle' } })).toEqual([])
  })
})

describe('Muse browser hint', () => {
  it('spots browser work in a reply', () => {
    expect(museBrowserHint({ text: '我打开了云电脑' })).toBe(true)
    expect(museBrowserHint({ text: 'done', tools: [{ name: 'open_url' }] })).toBe(true)
    expect(museBrowserHint({ text: 'done', richWidgets: [{ kind: 'session_card', cardType: 'vault' }] })).toBe(false)
    expect(museBrowserHint({ text: '好的' })).toBe(false)
    expect(museBrowserHint(undefined)).toBe(false)
  })
})
