import { NumberStepper, SwitchPill } from '@/components/ui/Controls'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import type { CollabRoom } from './model'
import { HOURLY_CAP_DEFAULT, HOURLY_CAP_MAX, HOURLY_CAP_MIN } from './hourlyCap'
import { updateRoomConfig } from './roomStore'

/** GOXF 每人每小时上限（效果图 v42-room-hourly-cap）：群设置「调度」单轮上限下面一行，默认关。 */
export function RoomHourlyCapSetting({ room }: { room: CollabRoom }) {
  useDesktopLocale()
  const cap = room.hourlyCap
  const label = desktopCopy('每人每小时', 'Per member per hour')
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-secondary">{label}</span>
        <div className="flex items-center gap-2">
          {cap !== undefined && (
            <NumberStepper value={cap} onChange={(hourlyCap) => updateRoomConfig(room.id, { hourlyCap })}
              min={HOURLY_CAP_MIN} max={HOURLY_CAP_MAX} suffix={desktopCopy('条', '')}
              aria-label={desktopCopy('每人每小时最多', 'Max replies per member per hour')} />
          )}
          <SwitchPill checked={cap !== undefined} size="sm" aria-label={desktopCopy('每人每小时上限', 'Hourly limit per member')}
            onCheckedChange={(on) => updateRoomConfig(room.id, { hourlyCap: on ? HOURLY_CAP_DEFAULT : undefined })} />
        </div>
      </div>
      <p className="text-[11px] text-ink-muted">
        {desktopCopy('到上限的成员先不叫，过了一小时自动恢复。你自己 @ 不受限。',
          'A member at the limit is skipped until the hour frees up. Your own @mentions always go through.')}
      </p>
    </div>
  )
}
