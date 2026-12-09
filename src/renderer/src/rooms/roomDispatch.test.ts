import { expect, it } from 'vitest'
import type { CollabRoom, RoomMember } from './model'
import { dispatchLine } from './roomDispatch'

const members = [{ botId: 'k', name: 'Kimi' }] as RoomMember[]
const room = (patch: Partial<CollabRoom>) => ({ mode: 'auto', members, ...patch }) as CollabRoom

it('GOXF #68: says how the room assigns, in submitBrief order', () => {
  expect(dispatchLine(room({ routeMode: 'score' }), { coordinator: 'Grok', backup: 'Dot' }))
    .toEqual({ parts: ['自动派人', '按专长', '总控 @Grok（备用 @Dot）'] })
  expect(dispatchLine(room({ routeMode: 'simple' }), {}).parts).toEqual(['自动派人', '简单派人', '没设总控'])
  expect(dispatchLine(room({ mode: 'manual' }), { coordinator: 'Grok' }))
    .toEqual({ parts: ['手动派人', '默认'], note: '@ 谁谁回，不 @ 没人回' })
  expect(dispatchLine(room({ workflow: 'parallel' }), { coordinator: 'Grok' }))
    .toEqual({ parts: ['并行', '所有在线成员各答一份'], note: '总控不参与' })
  expect(dispatchLine(room({ workflow: 'relay', relayHops: 3 }), {}).parts).toEqual(['接力', '@ 谁接给谁，最多 3 跳'])
  expect(dispatchLine(room({ coordinatorId: 'k', workflow: 'parallel' }), {}))
    .toEqual({ parts: ['群管理员 @Kimi 分派'], note: '协作方式暂不生效' })
})
