import { useEffect } from 'react'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { RoomTranscript } from '@/rooms/RoomTranscript'
import { useRooms } from '@/rooms/roomStore'

/** v34 真实组件：可能已送达 / 未送达 两种失败，并自动点开「可能已送达」那条的重试确认。 */
const member = (botId: string, name: string): RoomMember => ({ botId, name, accountId: `acc-${botId}`, platform: 'meta-muse' } as RoomMember)
const MEMBERS = [member('m', 'Muse'), member('d', 'Dot')]
const at = new Date(2026, 11, 3, 20, 14).getTime()
const MESSAGES: RoomMessage[] = [
  { id: 'h1', author: 'User', text: '@Muse 把上周的周报整理成三段', createdAt: at,
    failures: [{ botId: 'm', name: 'Muse', error: '等待确认超时', delivered: false, uncertain: true, noticeId: 'n1' }] },
  { id: 'n1', author: 'BotArk', notice: true, text: 'Muse 本轮可能已送达，未确认。', createdAt: at },
  { id: 'h2', author: 'User', text: '@Dot 也看一下', createdAt: at,
    failures: [{ botId: 'd', name: 'Dot', error: '未连接', delivered: false, noticeId: 'n2' }] },
  { id: 'n2', author: 'BotArk', notice: true, text: 'Dot 本轮未送达。', createdAt: at }
]
useRooms.setState({ rooms: [{ id: 'mock', title: '周报', members: MEMBERS, messages: MESSAGES, mode: 'manual', limit: 8, brief: '' } as CollabRoom] })

export function V34bRoomUncertainRealMock() {
  useEffect(() => {
    const button = [...document.querySelectorAll('p button')].find((b) => b.parentElement?.textContent?.includes('可能已送达'))
    ;(button as HTMLButtonElement | undefined)?.click()
  }, [])
  return (
    <div className="h-[760px] w-[1140px]">
      <div className="flex w-[620px] flex-col gap-5 rounded-2xl border border-line bg-main p-5">
        <RoomTranscript roomId="mock" members={MEMBERS} messages={MESSAGES} onMentionReply={() => {}} onExport={() => {}} />
      </div>
    </div>
  )
}
