import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/Menu'
import { Copy, CornerDownRight } from 'lucide-react'
import type { CollabRoom } from '@/rooms/model'
import { RoomContextSections } from '@/rooms/RoomContextSections'
import { DistillMenuItem, NewTopicButton, NewTopicDivider } from '@/rooms/RoomContextUi'
import { useRooms } from '@/rooms/roomStore'

/** v32b：真实组件截图（RoomContextSections / RoomContextUi），数据为假群。 */
const ROOM = {
  id: 'mock-room-context',
  title: '架构评审',
  mode: 'manual',
  brief: '',
  members: [
    { botId: 'a', name: 'Claude', platform: 'meta-muse', cursor: 0 },
    { botId: 'b', name: 'GPT', platform: 'meta-muse', cursor: 0 },
    { botId: 'c', name: 'Hark', platform: 'meta-muse', cursor: 0 }
  ],
  messages: [{ id: 'm1', author: 'Claude', authorBotId: 'a', text: '结论：本地存储用 SQLite，不上云。', createdAt: 0 }],
  memberRoles: { a: '安全审查', b: '性能与体积' },
  sharedSkills: [
    { id: 's1', name: '先给结论', content: '回答先给一句结论，再列理由，不超过 5 条。', enabled: true },
    { id: 's2', name: '中文 + 北京时间', content: '用中文回答，时间写北京时间并标明。', enabled: true },
    { id: 's3', name: '代码评审清单', content: '逐条检查：边界条件、错误处理、测试覆盖……', enabled: false }
  ],
  sharedContext: '项目：BotArk 自用版，Electron + TypeScript。\n目标用户只有自己，Windows 便携版。\n\n[本轮结论 · 2026-12-03 10:40]\n- @Claude: 本地存储用 SQLite，不上云。'
} as unknown as CollabRoom

useRooms.setState((s) => ({ rooms: [ROOM, ...s.rooms.filter((r) => r.id !== ROOM.id)] }))

export function V32bRoomContextLiveMock() {
  const room = useRooms((s) => s.rooms.find((r) => r.id === ROOM.id)) ?? ROOM
  return (
    <div className="flex items-start gap-6">
      <div className="w-[340px] rounded-2xl border border-line bg-main shadow-soft">
        <RoomContextSections room={room} />
      </div>
      <div className="flex w-[600px] flex-col gap-4 rounded-2xl border border-line bg-main p-4 shadow-soft">
        <div className="flex justify-end"><NewTopicButton roomId={room.id} /></div>
        <p className="self-center rounded-full bg-sunken px-3 py-1 text-[12px] text-ink-secondary">已沉淀到群背景 · {room.sharedContext?.length ?? 0} / 8000 字</p>
        <NewTopicDivider />
        <div className="h-[200px]">
          <Menu open modal={false}>
            <MenuTrigger asChild><span className="block size-0" /></MenuTrigger>
            <MenuContent align="start" side="bottom" className="min-w-52">
              <MenuItem><CornerDownRight aria-hidden /> 引用</MenuItem>
              <MenuItem><Copy aria-hidden /> 复制</MenuItem>
              <DistillMenuItem roomId={room.id} message={room.messages[0]!} />
            </MenuContent>
          </Menu>
        </div>
      </div>
    </div>
  )
}
