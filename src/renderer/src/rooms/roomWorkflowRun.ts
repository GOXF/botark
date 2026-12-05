import type { AttachmentMeta } from '@adapters/types'
import { isFinal, type CollabRoom, type RoomMember, type RoomMessage } from './model'
import {
  RELAY_HOPS_DEFAULT, briefText, clampRelayHops, lockBatches, parallelPrompt, parallelTargets, relayNext,
  charCount, relayNote, relayPrompt, relayStart, reviewMaterial, reviewNote, reviewOrder, reviewPrompt, reviewStageAt, stageLabel, workflowOf,
  type PromptBase, type RelayReply, type WorkflowStage
} from './roomWorkflow'

/** 一次工作流发言：提示词由本模块的纯函数给出，不走 turnPrompt。 */
export interface WorkflowTurn {
  prompt: string
  /** 发给这位成员的附件（用户的 + 评审稿 .md）；仍按平台过滤（sendableAttachments）。 */
  attachments?: AttachmentMeta[]
  stage: WorkflowStage
}

export interface WorkflowReply { text: string }

/**
 * roomStore 提供的挂钩（这里不碰 zustand / 适配器，方便单测）。
 * claimTurn 计入房间 limit 轮数上限，超了返回 false。
 */
export interface WorkflowDeps {
  signal: AbortSignal
  trigger: RoomMessage
  /** GOXF #75: resolves at once unless the room is paused; then when it is resumed. */
  waitIfPaused?: (next: RoomMember[]) => Promise<void> | undefined
  room: () => CollabRoom | undefined
  isOnline: (member: RoomMember) => boolean
  lockKey: (member: RoomMember) => string
  claimTurn: (members: RoomMember[]) => boolean
  ask: (member: RoomMember, turn: WorkflowTurn) => Promise<WorkflowReply>
  post: (member: RoomMember, reply: WorkflowReply, stage: WorkflowStage, final: boolean) => void
  fail: (member: RoomMember, error: unknown) => void
  setError: (text: string) => void
}

type Settled = { member: RoomMember; reply?: WorkflowReply }

function promptBase(room: CollabRoom, member: RoomMember, trigger: RoomMessage): PromptBase {
  return { roomTitle: room.title, member, roster: room.members, brief: briefText(trigger) }
}

/**
 * 一批成员同时发言（Promise.allSettled）。同账号（lockKey 相同）的人分到不同批次串行，
 * 保持 turnLockKey 互斥。各自失败记 fail，不挡别人。超过 limit 的人不发，并报错。
 */
async function runBatch(deps: WorkflowDeps, members: RoomMember[], turnFor: (m: RoomMember) => WorkflowTurn): Promise<Settled[]> {
  const settled: Settled[] = []
  for (const batch of lockBatches(members, deps.lockKey)) {
    deps.signal.throwIfAborted()
    const paused = deps.waitIfPaused?.(batch)
    if (paused) {
      await paused
      deps.signal.throwIfAborted()
    }
    if (!deps.claimTurn(batch)) return settled
    const results = await Promise.allSettled(batch.map(async (member) => {
      const turn = turnFor(member)
      const reply = await deps.ask(member, turn)
      deps.signal.throwIfAborted()
      deps.post(member, reply, turn.stage, turn.stage.kind === 'final' || (turn.stage.kind === 'relay' && isFinal(reply.text)))
      return reply
    }))
    deps.signal.throwIfAborted()
    results.forEach((result, i) => {
      const member = batch[i]!
      if (result.status === 'fulfilled') settled.push({ member, reply: result.value })
      else {
        deps.fail(member, result.reason)
        settled.push({ member })
      }
    })
  }
  return settled
}

export async function runParallel(deps: WorkflowDeps): Promise<void> {
  const room = deps.room()
  if (!room) return
  const targets = parallelTargets(deps.trigger.text, room.members, deps.isOnline)
  await runBatch(deps, targets, (member) => ({
    prompt: parallelPrompt(promptBase(room, member, deps.trigger)),
    attachments: deps.trigger.attachments,
    stage: { kind: 'parallel', index: 0 }
  }))
}

export async function runReview(deps: WorkflowDeps): Promise<void> {
  const room = deps.room()
  if (!room) return
  const order = reviewOrder(room.members, deps.isOnline)
  const sections: string[] = []
  let position = 0
  for (const [i, member] of order.entries()) {
    // 初稿没出来时，下一位顶上出初稿；之后按剩余人数排阶段，最后一位定稿。
    const remaining = order.length - i
    const stage = reviewStageAt(position, position + remaining)
    const previous = sections.join('\n\n')
    const material = previous ? reviewMaterial(previous, position, member.platform, `review-stage-${position}-${member.botId}`) : undefined
    const note = material ? reviewNote(previous, material, member.name) : undefined
    const [result] = await runBatch(deps, [member], () => ({
      prompt: reviewPrompt({ ...promptBase(room, member, deps.trigger), stage, total: position + remaining, previous: material?.inline }),
      attachments: [...(deps.trigger.attachments ?? []), ...(material?.attachments ?? [])],
      stage: note ? { ...stage, note } : stage
    }))
    if (!result) return // 已达轮数上限
    if (!result.reply) {
      if (stage.kind === 'final') deps.setError(`定稿成员 @${member.name} 未回复，最后一版是上一阶段的稿。`)
      continue
    }
    sections.push(`【${stageLabel(stage)} · @${member.name}】\n${result.reply.text}`)
    position++
  }
}

export async function runRelay(deps: WorkflowDeps): Promise<void> {
  const room = deps.room()
  if (!room) return
  const maxHops = clampRelayHops(room.relayHops) ?? RELAY_HOPS_DEFAULT
  const visited = new Set<string>()
  let wave: Array<{ member: RoomMember; from?: { name: string; excerpt: string; total?: number; note?: string } }> =
    relayStart(deps.trigger.text, room.members, deps.isOnline).map((member) => ({ member }))
  for (let hop = 0; wave.length; hop++) {
    for (const { member } of wave) visited.add(member.botId)
    const visitedNames = room.members.filter((m) => visited.has(m.botId)).map((m) => m.name)
    const fromOf = new Map(wave.map((w) => [w.member.botId, w.from]))
    const settled = await runBatch(deps, wave.map((w) => w.member), (member) => ({
      prompt: relayPrompt({ ...promptBase(room, member, deps.trigger), hop, maxHops, from: fromOf.get(member.botId), visitedNames }),
      attachments: hop === 0 ? deps.trigger.attachments : undefined,
      stage: { kind: 'relay', index: hop, ...(fromOf.get(member.botId)?.note ? { note: fromOf.get(member.botId)!.note } : {}) }
    }))
    const replies: RelayReply[] = settled.flatMap(({ member, reply }) =>
      reply && !isFinal(reply.text) ? [{ botId: member.botId, name: member.name, text: reply.text }] : [])
    if (settled.length < wave.length || settled.some(({ reply }) => reply && isFinal(reply.text))) return
    const roster = deps.room()?.members ?? room.members
    wave = relayNext(replies, roster, visited, hop, maxHops)
      .map((t) => ({ member: t.member, from: { name: t.from.name, excerpt: t.excerpt, total: charCount(t.from.text), note: relayNote(t.from.name, t.from.text) } }))
  }
}

/** roomStore.submitBrief 的挂钩：非 default 模式由这里接管本轮。 */
export async function runRoomWorkflow(deps: WorkflowDeps): Promise<void> {
  const room = deps.room()
  if (!room) return
  switch (workflowOf(room)) {
    case 'parallel': return runParallel(deps)
    case 'review': return runReview(deps)
    case 'relay': return runRelay(deps)
    default: return
  }
}
