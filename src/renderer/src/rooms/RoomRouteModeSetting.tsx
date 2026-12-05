import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { InlineEdit } from '@/components/ui/InlineEdit'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'
import type { CollabRoom, RoomMember } from './model'
import { resolveSeatIds } from './roomCoordinator'
import { NO_BRIEF_HINT, ROUTE_MODE_OPTIONS, routeModeHint, routeModeOf, setBotBrief, type RouteMode } from './roomRouteMode'
import { updateRoomConfig } from './roomStore'

/** GOXF #70：群设置「调度」里的派人方式（简单派人 / 按专长自动选），下方一行说明随选项变。 */
export function RoomRouteModeSetting({ room }: { room: CollabRoom }) {
  const mode = routeModeOf(room)
  const bots = useBotStore((s) => s.bots)
  const coordinatorId = usePrefsStore((s) => s.roomCoordinatorId)
  const backupId = usePrefsStore((s) => s.roomBackupCoordinatorId)
  const seats = resolveSeatIds({ coordinatorId, backupId }, room, (id) => bots.some((b) => b.id === id))
  const groupAdmin = Boolean(room.coordinatorId)
  const manual = room.mode !== 'auto'
  const locked = groupAdmin || manual
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-secondary">派人方式</span>
        <SegmentedControl<RouteMode>
          value={mode}
          onValueChange={(routeMode) => updateRoomConfig(room.id, { routeMode })}
          size="sm"
          aria-label="派人方式"
          options={ROUTE_MODE_OPTIONS.map((o) => ({ ...o, disabled: locked }))}
        />
      </div>
      <p className="text-[12px] text-ink-muted">
        {routeModeHint(mode, { groupAdmin, manual, hasCoordinator: Boolean(seats.coordinatorId) })}
      </p>
    </div>
  )
}

/**
 * GOXF #70：选「按专长自动选」时，没写简介的成员名下一行提示 + 「写一句简介」。
 * 简介就是 Bot 的 description（打分读的那一段），点按钮在这里直接写一句。
 */
export function MemberBriefHint({ member }: { member: RoomMember }) {
  const [editing, setEditing] = useState(false)
  return (
    <div className="flex flex-col gap-1.5 pl-[34px]">
      <p className="text-[12px] text-ink-muted">{NO_BRIEF_HINT}</p>
      {editing ? (
        <InlineEdit
          value=""
          label={`${member.name} 的简介`}
          maxLength={120}
          className="text-[12px]"
          onCommit={(text) => setBotBrief(member.botId, text)}
          onDone={() => setEditing(false)}
        />
      ) : (
        <div><Button size="sm" onClick={() => setEditing(true)}>写一句简介</Button></div>
      )}
    </div>
  )
}
