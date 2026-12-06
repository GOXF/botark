import { beforeEach, describe, expect, it } from 'vitest'
import { useBotStore } from '@/store/botStore'
import type { Bot } from '@/types'
import type { CollabRoom } from './model'
import { addRoom } from './roomStore'
import { routeLineText, type RouteStep } from './roomCoordinator'
import { needsBrief, routeModeHint, routeModeOf, setBotBrief } from './roomRouteMode'

const room = (routeMode?: 'simple' | 'score') => ({ id: 'r', title: 'g', members: [], messages: [], mode: 'auto', limit: 4, brief: '', createdAt: 0, ...(routeMode ? { routeMode } : {}) }) as CollabRoom
const ctx = { groupAdmin: false, manual: false, hasCoordinator: true }

describe('GOXF #70 派人方式', () => {
  beforeEach(() => {
    useBotStore.setState({ bots: [{ id: 'b1', name: '文案', description: '', platformId: 'meta-muse', accountIds: ['a'], activeAccountId: 'a' } as unknown as Bot] })
  })

  it('an older room without the field keeps 按专长', () => {
    expect(routeModeOf(room())).toBe('score')
    expect(routeModeOf(room('simple'))).toBe('simple')
    expect(routeModeOf(room('score'))).toBe('score')
  })

  it('the hint follows the choice', () => {
    expect(routeModeHint('simple', ctx)).toBe('@ 谁就谁答；引用谁的消息就谁答；都没有就交给总控。')
    expect(routeModeHint('score', ctx)).toContain('名字和简介')
    expect(routeModeHint('simple', { ...ctx, hasCoordinator: false })).toContain('第一位在线成员')
    expect(routeModeHint('simple', { ...ctx, groupAdmin: true })).toContain('暂不生效')
    expect(routeModeHint('score', { ...ctx, manual: true })).toContain('暂不生效')
  })

  it('asks for a 简介 only under 按专长, only when there is none', () => {
    expect(needsBrief(room('score'), '')).toBe(true)
    expect(needsBrief(room(), '  ')).toBe(true)
    expect(needsBrief(room('score'), '写公众号文章')).toBe(false)
    expect(needsBrief(room('simple'), '')).toBe(false)
  })

  it('writing a 简介 updates the bot the score reads', () => {
    setBotBrief('b1', '  写公众号文章、润色标题 ')
    expect(useBotStore.getState().bots[0]!.description).toBe('写公众号文章、润色标题')
  })

  it('the「谁来答」line says why', () => {
    const step = (s: Partial<RouteStep>) => ({ botId: 'x', name: '主编', seat: 'coordinator', reason: 'unnamed', ...s }) as RouteStep
    expect(routeLineText(step({}))).toBe('交给总控 主编 · 没有指定成员')
    expect(routeLineText(step({ reason: 'no-pick' }))).toBe('交给总控 主编 · 没人匹配')
    expect(routeLineText(step({ name: '码农', seat: 'member', reason: 'score', words: ['React', '前端', 'bug'] }))).toBe('由 码农 回答 · 匹配「React、前端、bug」')
    expect(routeLineText(step({ name: '码农', seat: 'member', reason: 'mention' }))).toBe('由 码农 回答 · 你 @ 了 TA')
  })

  it('a new room starts on 简单派人', () => {
    useBotStore.setState({
      bots: [
        { id: 'bot_a', name: 'A', platformId: 'meta-muse', accountIds: ['acc_a'], activeAccountId: 'acc_a' } as Bot,
        { id: 'bot_b', name: 'B', platformId: 'meta-muse', accountIds: ['acc_b'], activeAccountId: 'acc_b' } as Bot
      ],
      accounts: {
        acc_a: { id: 'acc_a', platformId: 'meta-muse', displayName: 'A', handle: 'a', status: 'online' },
        acc_b: { id: 'acc_b', platformId: 'meta-muse', displayName: 'B', handle: 'b', status: 'online' }
      }
    })
    expect(addRoom('g', ['bot_a', 'bot_b'], 'auto', 4).routeMode).toBe('simple')
  })
})
