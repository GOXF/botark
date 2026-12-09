/**
 * GOXF #84 换人接手（效果图 v46-room-member-rebind）：给一个座位换一个 Bot。
 * 只列不在群里的 Bot；未连接的灰着，点一下先连接。角色、进度、读到哪里跟着座位走。
 */
import { useState } from 'react'
import { Check } from 'lucide-react'
import { getPlatform } from '@adapters/platforms'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useBotStore } from '@/store/botStore'
import { rebindRoomMember, useRooms } from './roomStore'

const ready = (status?: string) => status === 'online' || status === 'attention' || status === 'busy'

export function RoomRebindDialog({ roomId, botId, open, onOpenChange }: {
  roomId: string; botId: string; open: boolean; onOpenChange: (v: boolean) => void
}) {
  useDesktopLocale()
  const room = useRooms((s) => s.rooms.find((r) => r.id === roomId))
  const speaking = useRooms((s) => Boolean(s.speakers[roomId]))
  const bots = useBotStore((s) => s.bots)
  const accounts = useBotStore((s) => s.accounts)
  const connectAccount = useBotStore((s) => s.connectAccount)
  const [pick, setPick] = useState<string>()
  const [error, setError] = useState<string>()
  const member = room?.members.find((m) => m.botId === botId)
  if (!room || !member) return null
  const inRoom = new Set(room.members.map((m) => m.botId))
  const candidates = bots.filter((b) => !inRoom.has(b.id))
    .sort((a, b) => Number(ready(accounts[b.activeAccountId]?.status)) - Number(ready(accounts[a.activeAccountId]?.status)))
  const role = room.memberRoles?.[botId]?.trim()
  const picked = bots.find((b) => b.id === pick)

  const close = (v: boolean) => {
    if (!v) { setPick(undefined); setError(undefined) }
    onOpenChange(v)
  }
  const confirm = () => {
    if (!pick) return
    const res = rebindRoomMember(roomId, botId, pick)
    if (!res.ok) { setError(res.error ?? desktopCopy('换人失败', 'Could not hand over')); return }
    close(false)
  }

  return (
    <Dialog open={open} onOpenChange={close} title={desktopCopy('换一个 Bot 接手 @{0}', 'Hand @{0} over to another Bot', [member.name])}
      description={role
        ? desktopCopy('座位保留：角色「{0}」、这一轮进度、读到哪里。新 Bot 第一次发言时会收到交接说明。', 'The seat keeps its role “{0}”, progress and read position. The new Bot gets a handover note on its first turn.', [role])
        : desktopCopy('座位保留：角色、这一轮进度、读到哪里。新 Bot 第一次发言时会收到交接说明。', 'The seat keeps its role, progress and read position. The new Bot gets a handover note on its first turn.')}
      showDescription className="max-w-120"
      footer={<>
        <Button variant="secondary" onClick={() => close(false)}>{desktopCopy('取消', 'Cancel')}</Button>
        <Button variant="primary" disabled={!picked || speaking} onClick={confirm}
          title={speaking ? desktopCopy('这一轮还在进行，结束或停止后再换', 'Wait for this round to finish or stop it first') : undefined}>
          {picked ? desktopCopy('让 {0} 接手', 'Hand over to {0}', [picked.name]) : desktopCopy('接手', 'Hand over')}
        </Button>
      </>}>
      <div className="flex flex-col gap-1">
        {error && <p role="alert" className="px-1 pb-1 text-[12px] text-status-error">{error}</p>}
        {speaking && <p className="px-1 pb-1 text-[12px] text-ink-muted">{desktopCopy('这一轮还在进行，结束或停止后再换。', 'This round is still running; stop it or wait before handing over.')}</p>}
        {candidates.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-muted">{desktopCopy('没有可接手的 Bot 了', 'No other Bot can take over')}</p>
        ) : candidates.map((b) => {
          const acc = accounts[b.activeAccountId]
          const online = ready(acc?.status)
          const checked = pick === b.id
          const choose = async () => {
            if (!online) {
              if (!b.activeAccountId || acc?.pending) return
              await connectAccount(b.activeAccountId)
              if (!ready(useBotStore.getState().accounts[b.activeAccountId]?.status)) return
            }
            setPick(b.id)
          }
          return (
            <button key={b.id} type="button" role="radio" aria-checked={checked} onClick={() => void choose()}
              className={cn('press flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left',
                checked ? 'bg-active' : 'hover:bg-hover', !online && 'opacity-60')}>
              <BotAvatar emoji={b.emoji} seed={b.id} avatar={b.avatar} avatarShape={b.avatarShape} avatarColor={b.avatarColor}
                platformId={b.platformId} status={acc?.status ?? 'offline'} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-ink">{b.name}</span>
                <span className="block truncate text-[11px] text-ink-muted">
                  {online ? desktopCopy('{0} · 在线', '{0} · Online', [getPlatform(b.platformId).name])
                    : acc?.pending ? desktopCopy('连接中…', 'Connecting…') : desktopCopy('未连接 · 点击连接', 'Not connected · click to connect')}
                </span>
              </span>
              {checked && <Check className="size-4 shrink-0 text-accent-600" aria-hidden />}
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}
