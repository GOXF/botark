import { ChatApprovals } from '@/components/chat/ApprovalCard'
import { HarkAskCards, useHarkAsks } from '@/components/hark/HarkAskCard'
import { HarkBrowserCard } from '@/components/hark/HarkBrowserCard'
import { MuseBrowserCard } from '@/components/muse/MuseBrowserCard'
import { museBrowserHint } from '@/components/muse/museBrowserHint'
import { useEffect, useState } from 'react'
import { useBotStore } from '@/store/botStore'
import { useWatchHarkProject } from './harkMemberLive'
import { projectFrameReader } from './harkProjectReplies'
import { useRoomHarkTargets } from './memberStatus'
import type { CollabRoom, RoomMember } from './model'
import { roomAsksAnchor } from './roomActivity'

const READY = new Set(['online', 'busy', 'attention'])

/**
 * Keeps one Hark project's live line in the room's store (one per watched project, never in a loop),
 * and brings its replies into the room: a live bubble for the room's session, posts for other projects.
 */
function HarkWatch({ roomId, botId, accountId, conversationId }: { roomId: string; botId: string; accountId: string; conversationId: string }) {
  const [reader] = useState(() => projectFrameReader(roomId, { botId }, conversationId))
  useEffect(() => () => reader.stop(), [reader])
  useWatchHarkProject(accountId, conversationId, reader.read)
  return null
}

/** A Hark member's browser for one project, flagged when that project needs you. */
function HarkTargetBrowser({ accountId, conversationId }: { accountId: string; conversationId: string }) {
  const asks = useHarkAsks(accountId, conversationId)
  return <HarkBrowserCard accountId={accountId} sessionId={conversationId} attention={asks.length > 0} dockable={false} />
}

/** A Hark member's「需要你」for one project: a code, sign-in or approval answered right here. */
function HarkTargetAsks({ accountId, conversationId }: { accountId: string; conversationId: string }) {
  const asks = useHarkAsks(accountId, conversationId)
  if (!asks.length) return null
  return <HarkAskCards accountId={accountId} sessionId={conversationId} asks={asks} className="" />
}

type Target = { member: RoomMember; conversationId: string }

/**
 * GOXF v25: everything members are doing outside the room's turn, docked over the
 * composer like the chat's dock: browsers (Hark, Muse), then
 * the cards that need you (Hark asks, Muse/Grok approvals). Capped and scrolling,
 * so the composer always stays on screen.
 */
export function RoomMemberDock({ room, speaker }: { room: CollabRoom; speaker?: string }) {
  const accounts = useBotStore((s) => s.accounts)
  const targets = useRoomHarkTargets(room.members)
  const ready = (m: RoomMember) => READY.has(accounts[m.accountId]?.status ?? '')

  const harkTargets: Target[] = room.members
    .filter((m) => m.platform === 'hark' && ready(m))
    .flatMap((member) => (targets[member.botId] ?? []).map((conversationId) => ({ member, conversationId })))
  const museMembers = room.members.filter((m) => m.platform === 'meta-muse' && ready(m))
  const approvalMembers = room.members.filter((m, i, all) =>
    (m.platform === 'meta-muse' || m.platform === 'grok') && m.accountId &&
    all.findIndex((x) => x.accountId === m.accountId && x.agentId === m.agentId) === i)
  const key = (t: Target) => JSON.stringify([t.member.accountId, t.conversationId])

  return (
    <>
      {harkTargets.map((t) => <HarkWatch key={JSON.stringify([room.id, t.member.botId, t.conversationId])} roomId={room.id} botId={t.member.botId}
        accountId={t.member.accountId} conversationId={t.conversationId} />)}
      <div className="max-h-[45%] shrink-0 overflow-y-auto overscroll-contain px-6">
        <div className="mx-auto flex w-full max-w-[780px] flex-col gap-2 empty:hidden">
          {harkTargets.map((t) => <HarkTargetBrowser key={key(t)} accountId={t.member.accountId} conversationId={t.conversationId} />)}
          {museMembers.map((m) => {
            const latest = room.messages.findLast((msg) => msg.authorBotId === m.botId)
            return (
              <div key={m.botId} className="-mx-5">
                <MuseBrowserCard accountId={m.accountId} sessionId={m.sessionId} replyId={latest?.id}
                  typing={speaker === m.name} activeHint={museBrowserHint(latest)} />
              </div>
            )
          })}
          {room.members.map((m) => {
            const own = harkTargets.filter((t) => t.member.botId === m.botId)
            const approvals = approvalMembers.includes(m)
            if (!own.length && !approvals) return null
            return (
              <div key={m.botId} id={roomAsksAnchor(m.botId)} className="flex flex-col gap-2 empty:hidden">
                {own.map((t) => <HarkTargetAsks key={key(t)} accountId={m.accountId} conversationId={t.conversationId} />)}
                {approvals && (m.platform === 'meta-muse' || m.platform === 'grok') && (
                  <ChatApprovals accountId={m.accountId} platformId={m.platform} agentId={m.agentId} />
                )}
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
