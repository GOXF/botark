/**
 * GOXF「谁来答」: the two minimal dropdowns for the 总控 / 备用总控 seats.
 * GlobalCoordinatorRow sits in 设置 → 通用 (one 总控 + one 备用 for the whole app);
 * RoomCoordinatorPick sits in a group chat's 调度 section (which bots fill the seats here).
 */
import { Select } from '@/components/ui/Select'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'
import type { CollabRoom } from './model'
import { setRoomCoordinatorPick } from './roomStore'

const NONE = '__none__'
const FOLLOW = '__global__'

function useBotOptions() {
  const bots = useBotStore((s) => s.bots)
  return bots.map((b) => ({ value: b.id, label: b.name.trim() || b.id }))
}

export function GlobalCoordinatorRow() {
  const options = useBotOptions()
  const coordinatorId = usePrefsStore((s) => s.roomCoordinatorId)
  const backupId = usePrefsStore((s) => s.roomBackupCoordinatorId)
  const set = usePrefsStore((s) => s.setRoomCoordinators)
  const withNone = [{ value: NONE, label: '不设' }, ...options]
  const value = (id?: string) => (id && options.some((o) => o.value === id) ? id : NONE)
  const pick = (id: string) => (id === NONE ? undefined : id)
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5">
      <div className="min-w-0">
        <p className="text-[14px] font-medium text-ink">群聊总控</p>
        <p className="text-[12px] text-ink-muted">没人适合、需要多人或成员答不上时交给总控；总控不行交给备用</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Select size="sm" aria-label="总控" value={value(coordinatorId)} options={withNone}
          onValueChange={(id) => set({ coordinatorId: pick(id), backupId })} />
        <Select size="sm" aria-label="备用总控" value={value(backupId)}
          options={withNone.map((o) => o.value === NONE ? { ...o, label: '不设备用' } : o).filter((o) => o.value !== coordinatorId)}
          onValueChange={(id) => set({ coordinatorId, backupId: pick(id) })} />
      </div>
    </div>
  )
}

export function RoomCoordinatorPick({ room }: { room: CollabRoom }) {
  const options = useBotOptions()
  const globalCoordinator = usePrefsStore((s) => s.roomCoordinatorId)
  const globalBackup = usePrefsStore((s) => s.roomBackupCoordinatorId)
  const name = (id?: string) => options.find((o) => o.value === id)?.label
  const pick = room.coordinatorPick ?? {}
  const row = (label: string, seat: 'coordinatorId' | 'backupId', globalId?: string) => (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-secondary">{label}</span>
      <Select size="xs" variant="field" aria-label={label}
        value={pick[seat] && options.some((o) => o.value === pick[seat]) ? pick[seat]! : FOLLOW}
        options={[{ value: FOLLOW, label: `跟随全局（${name(globalId) ?? '不设'}）` }, ...options]}
        onValueChange={(id) => setRoomCoordinatorPick(room.id, { ...pick, [seat]: id === FOLLOW ? undefined : id })} />
    </div>
  )
  return (
    <>
      {row('总控', 'coordinatorId', globalCoordinator)}
      {row('备用总控', 'backupId', globalBackup)}
    </>
  )
}
