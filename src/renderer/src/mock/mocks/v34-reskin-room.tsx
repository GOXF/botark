import './v34-reskin-board.css'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { useEffect } from 'react'
import { setRoomDraft } from '@/rooms/roomComposerEvents'
import { RoomView } from '@/rooms/RoomView'
import { useRooms } from '@/rooms/roomStore'
import { useBotStore } from '@/store/botStore'

/**
 * v34 界面换皮：群聊页「现在」vs「BoardUI 风格」。
 * 两张都是真 RoomView（同一份假群数据）；「BoardUI 风格」只是外面包了 .goxf-skin-board，
 * 改的是 token 值和少量组件级规则（见 v34-reskin-board.css），组件代码不动。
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
const roomFor = (id: string): CollabRoom =>
  ({ id, title: '架构评审', mode: 'manual', limit: 8, brief: '', members: MEMBERS, messages: MESSAGES } as unknown as CollabRoom)

const IDS = ['mock-v34-before', 'mock-v34-after']
useRooms.setState((s) => ({
  rooms: [...IDS.map(roomFor), ...s.rooms.filter((r) => !IDS.includes(r.id))],
}))
useBotStore.setState({ infoPanelOpen: false })

function Frame({ id, skin }: { id: string; skin?: boolean }) {
  useEffect(() => {
    const t = setTimeout(() => setRoomDraft(id, '@Hark 汇总一下两位的意见，给最终方案'), 50)
    return () => clearTimeout(t)
  }, [id])
  return (
    <div className={skin ? 'goxf-skin-board v34-frame' : 'v34-frame'}>
      <div className="flex h-[720px] w-[880px] overflow-hidden rounded-2xl border border-line bg-main shadow-soft">
        <RoomView id={id} />
      </div>
    </div>
  )
}

export const V34ReskinBeforeMock = () => <Frame id={IDS[0]!} />
export const V34ReskinAfterMock = () => <Frame id={IDS[1]!} skin />
