import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { useEffect } from 'react'
import { setRoomDraft } from '@/rooms/roomComposerEvents'
import { RoomView } from '@/rooms/RoomView'
import { useRooms } from '@/rooms/roomStore'
import { useBotStore } from '@/store/botStore'
import { SettingsView } from '@/components/settings/SettingsView'

/**
 * v37 真实页面（换皮 PR A+B 后）：群聊页 RoomView、设置页 SettingsView，只看 token 生效后的整体效果。
 * 外壳（白底 + 浮面板）和气泡留给 PR C，这里外框照旧：canvas 底 + main 面板。
 */
const member = (botId: string, name: string): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform: 'meta-muse', cursor: 0 } as RoomMember)
const MEMBERS = [member('a', 'Claude'), member('b', 'GPT'), member('c', 'Hark')]
const at = new Date(2026, 11, 3, 17, 40).getTime()
const MESSAGES: RoomMessage[] = [
  { id: 'h1', author: 'User', text: '@Claude 本地存储用 SQLite 还是 IndexedDB？给结论和理由。', createdAt: at },
  { id: 'r1', author: 'Claude', authorBotId: 'a', createdAt: at + 60_000,
    text: '结论：用 SQLite（better-sqlite3，放主进程）。\n\n1. 群聊消息量大，要按群、按时间查，SQL 索引更省事；\n2. 主进程统一读写，多窗口不会互相覆盖；\n3. 备份就是拷一个文件。' },
  { id: 'h2', author: 'User', text: '@GPT 评审一下，有没有坑？', createdAt: at + 120_000 },
  { id: 'r2', author: 'GPT', authorBotId: 'b', createdAt: at + 180_000,
    text: '两个坑：原生模块要按 Electron 版本重编；便携版要把数据库放在 BotArkData 里，别写进程序目录。' }
]
const ID = 'mock-v37-room'
useRooms.setState((s) => ({
  rooms: [
    { id: ID, title: '架构评审', mode: 'manual', limit: 8, brief: '', members: MEMBERS, messages: MESSAGES } as unknown as CollabRoom,
    ...s.rooms.filter((r) => r.id !== ID)
  ]
}))
useBotStore.setState({ infoPanelOpen: false })

export function V37AppRoomMock() {
  useEffect(() => {
    const t = setTimeout(() => setRoomDraft(ID, '@Hark 汇总一下两位的意见，给最终方案'), 50)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="bg-canvas p-3">
      <div className="flex h-[720px] w-[880px] overflow-hidden rounded-2xl bg-main">
        <RoomView id={ID} />
      </div>
    </div>
  )
}

export function V37AppSettingsMock() {
  return (
    <div className="bg-canvas p-3">
      <div className="flex h-[760px] w-[1000px] overflow-hidden rounded-2xl bg-main">
        <SettingsView />
      </div>
    </div>
  )
}
