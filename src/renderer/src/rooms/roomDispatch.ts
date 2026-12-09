import { desktopCopy } from '@/lib/desktopCopy'
import type { CollabRoom } from './model'
import { routeModeOf } from './roomRouteMode'
import { RELAY_HOPS_DEFAULT, WORKFLOW_LABELS, clampRelayHops, workflowOf } from './roomWorkflow'

/**
 * GOXF #68（效果图 v45-room-dispatch-naming）：群标题栏下那一行「现在怎么派人」。
 * 顺序和 submitBrief 一致：群管理员 > 非默认协作方式（总控不参与）> 发言模式。
 */
export interface DispatchLine { parts: string[]; note?: string }

export const MODE_LABELS = {
  auto: () => desktopCopy('自动派人', 'Auto-assign'),
  manual: () => desktopCopy('手动派人', 'Manual')
}

export function dispatchLine(
  room: Pick<CollabRoom, 'mode' | 'coordinatorId' | 'routeMode' | 'workflow' | 'relayHops' | 'members'>,
  seats: { coordinator?: string; backup?: string }
): DispatchLine {
  if (room.coordinatorId) {
    const admin = room.members.find((m) => m.botId === room.coordinatorId)?.name ?? '?'
    return {
      parts: [desktopCopy('群管理员 @{0} 分派', 'Admin @{0} assigns', [admin])],
      note: desktopCopy('协作方式暂不生效', 'Collaboration mode is off')
    }
  }
  const workflow = workflowOf(room)
  const notCoordinator = desktopCopy('总控不参与', 'No coordinator')
  if (workflow === 'parallel') {
    return { parts: [WORKFLOW_LABELS.parallel, desktopCopy('所有在线成员各答一份', 'Every online member answers')], note: notCoordinator }
  }
  if (workflow === 'review') {
    return { parts: [WORKFLOW_LABELS.review, desktopCopy('初稿 → 挑漏洞 → 定稿', 'Draft → review → final')], note: notCoordinator }
  }
  if (workflow === 'relay') {
    const hops = clampRelayHops(room.relayHops) ?? RELAY_HOPS_DEFAULT
    return { parts: [WORKFLOW_LABELS.relay, desktopCopy('@ 谁接给谁，最多 {0} 跳', '@ hands on, up to {0} hops', [hops])], note: notCoordinator }
  }
  if (room.mode === 'manual') {
    return { parts: [MODE_LABELS.manual(), WORKFLOW_LABELS.default], note: desktopCopy('@ 谁谁回，不 @ 没人回', 'Only @mentioned members reply') }
  }
  const route = routeModeOf(room) === 'simple' ? desktopCopy('简单派人', 'Simple') : desktopCopy('按专长', 'By expertise')
  const seat = seats.coordinator
    ? seats.backup
      ? desktopCopy('总控 @{0}（备用 @{1}）', 'Coordinator @{0} (backup @{1})', [seats.coordinator, seats.backup])
      : desktopCopy('总控 @{0}', 'Coordinator @{0}', [seats.coordinator])
    : desktopCopy('没设总控', 'No coordinator')
  return { parts: [MODE_LABELS.auto(), route, seat] }
}
