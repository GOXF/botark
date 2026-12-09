import { NumberStepper } from '@/components/ui/Controls'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import type { CollabRoom } from './model'
import { updateRoomConfig } from './roomStore'
import { RELAY_HOPS_DEFAULT, RELAY_HOPS_MAX, ROOM_WORKFLOWS, WORKFLOW_LABELS, clampRelayHops, workflowOf, type RoomWorkflow } from './roomWorkflow'

const HINTS: Record<RoomWorkflow, string> = {
  default: '按上面的发言模式派人，总控兜底。下面的「接力」是另一回事：成员 @ 谁就接给谁。',
  parallel: '@全体 或不 @ 时，所有在线成员同时、各自独立回答。',
  review: '按成员顺序：第 1 位出初稿 → 中间挑漏洞 → 最后一位定稿。',
  relay: '成员回复里 @ 谁就接给谁，每跳最多 2 人，走过的人不再点。'
}

/** GOXF v32：群设置「调度」里的协作方式（默认 / 并行 / 评审 / 接力）与接力的最多跳数。 */
export function RoomWorkflowSetting({ room }: { room: CollabRoom }) {
  const workflow = workflowOf(room)
  // 有群管理员时消息先交给管理员分派，协作方式不生效（submitBrief 同样跳过）。
  const locked = Boolean(room.coordinatorId)
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] text-ink-secondary">协作方式</span>
        <SegmentedControl<RoomWorkflow>
          value={workflow}
          onValueChange={(next) => updateRoomConfig(room.id, { workflow: next })}
          fullWidth
          size="xs"
          aria-label="协作方式"
          options={ROOM_WORKFLOWS.map((value) => ({ value, label: WORKFLOW_LABELS[value], disabled: locked }))}
        />
        <p className="text-[11px] text-ink-muted">
          {locked ? '已设群管理员：消息先交给管理员分派，协作方式暂不生效。改回「自动派人」或「手动派人」后可选。' : HINTS[workflow]}
        </p>
      </div>
      {workflow === 'relay' && (
        <div className="flex items-center justify-between">
          <span className="text-[12px] text-ink-secondary">最多跳数</span>
          <NumberStepper
            value={clampRelayHops(room.relayHops) ?? RELAY_HOPS_DEFAULT}
            onChange={(relayHops) => updateRoomConfig(room.id, { relayHops })}
            min={1}
            max={RELAY_HOPS_MAX}
            suffix="跳"
            disabled={locked}
            aria-label="最多跳数"
          />
        </div>
      )}
    </>
  )
}
