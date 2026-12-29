import type { ReactNode } from 'react'
import { AgentAvatar } from '@/avatars/AgentAvatar'
import { BotAvatar } from '@/components/ui/Avatar'
import { GrokBotMark } from '@/components/ui/GrokBotMark'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import type { RoomMember } from './model'

export type RoomAvatarClusterSize = 'xs' | 'sm' | 'md' | 'lg' | 'row' | 'tile'

export interface RoomAvatarClusterProps {
  members: ReadonlyArray<RoomMember>
  /** A member speaking makes the lead avatar animate. */
  speakingName?: string
  /** Overrides speakingName: whether anyone in the group is speaking. */
  speaking?: boolean
  size?: RoomAvatarClusterSize
  ringClassName?: string
  className?: string
  /** Optional room appearance overrides (falls back to the member cluster). */
  seed?: string
  avatar?: string
  avatarShape?: string
  avatarColor?: string
  /**
   * Opt in to letting the speaking member request a WebGL focal slot. Defaults
   * to false so dense lists (sidebar rows, Live Runs room rows, inspector hero,
   * header capsule) stay on the engine SVG renderer and leave the room WebGL
   * slot to RoomView's speaker stage.
   */
  allowWebgl?: boolean
}

/** GOXF: one avatar per group; row / tile follow upstream's Grok Bot footprints (36px / 60px). */
const AVATAR_SIZE = { xs: 'sm', sm: 'sm', md: 'md', lg: 'lg', row: 'md', tile: 'xl' } as const

/** Pixel size of the lead AgentAvatar (upstream #349 Bloub) for each cluster size; matches AVATAR_SIZE. */
const AVATAR_PX: Record<RoomAvatarClusterSize, number> = {
  xs: 28,
  sm: 28,
  md: 36,
  lg: 64,
  row: 36,
  tile: 60
}

const BADGE: Record<RoomAvatarClusterSize, string> = {
  xs: '-right-1 -bottom-0.5 h-3.5 min-w-3.5 text-[9px]',
  sm: '-right-1 -bottom-0.5 h-3.5 min-w-3.5 text-[9px]',
  md: '-right-1 -bottom-0.5 h-4 min-w-4 text-[10px]',
  lg: '-right-0.5 bottom-0 h-6 min-w-6 text-[12px]',
  row: '-right-1 -bottom-0.5 h-4 min-w-4 text-[10px]',
  tile: '-right-0.5 bottom-0 h-6 min-w-6 text-[12px]'
}

const SINGLE_IMAGE_SIZE: Record<RoomAvatarClusterSize, string> = {
  xs: 'size-7',
  sm: 'size-7',
  md: 'size-9',
  lg: 'size-16',
  row: 'size-9',
  tile: 'size-[60px]'
}

const MARK_SIZE: Record<RoomAvatarClusterSize, number> = {
  xs: 24,
  sm: 28,
  md: 36,
  lg: 56,
  row: 36,
  tile: 60
}

/**
 * GOXF: a group chat shows one avatar like a conversation row — the first
 * member, plus a member-count badge (same as the sidebar), everywhere.
 * Upstream (#265): a room with its own appearance (photo or character)
 * shows that instead of the lead member; the count badge stays.
 * Upstream (#349): the lead member is drawn with the animated Bloub
 * `AgentAvatar` (WebGL only when `allowWebgl`); a lead bot with its own
 * chosen character (shape / color) keeps that character via `BotAvatar`.
 */
export function RoomAvatarCluster({
  members,
  speakingName,
  speaking,
  size = 'sm',
  ringClassName = 'ring-main',
  className,
  seed,
  avatar,
  avatarShape,
  avatarColor,
  allowWebgl = false
}: RoomAvatarClusterProps) {
  const list = Array.isArray(members) ? members : []
  const lead = list[0]
  const bot = useBotStore((s) => (lead ? s.bots.find((b) => b.id === lead.botId) : undefined))
  const working = speaking ?? Boolean(speakingName && list.some((m) => m.name === speakingName))
  const hasCustomAppearance = Boolean(avatar || avatarShape || avatarColor)
  const customSeed = seed ?? lead?.botId ?? 'room'

  let face: ReactNode
  if (avatar) {
    face = (
      <img
        src={avatar}
        alt=""
        aria-hidden
        draggable={false}
        className={cn('rounded-full object-cover ring-1 ring-line select-none', SINGLE_IMAGE_SIZE[size])}
      />
    )
  } else if (hasCustomAppearance) {
    face = (
      <span className="inline-flex items-center justify-center" aria-hidden>
        <GrokBotMark
          seed={customSeed}
          shape={avatarShape}
          color={avatarColor}
          followPointer={size === 'lg' || size === 'tile'}
          sizePx={MARK_SIZE[size]}
        />
      </span>
    )
  } else if (lead && !(bot?.avatarShape || bot?.avatarColor)) {
    face = (
      <AgentAvatar
        botId={lead.botId}
        name={lead.name}
        avatar={bot?.avatar}
        platformId={lead.platform}
        state={working ? 'speak' : 'idle'}
        focal={allowWebgl && working}
        focalPriority="room-cluster"
        animate={working}
        size={AVATAR_PX[size]}
        ringClassName={ringClassName}
      />
    )
  } else {
    face = (
      <BotAvatar
        emoji={bot?.emoji ?? '🤖'}
        seed={bot?.id ?? lead?.botId ?? 'room'}
        avatar={bot?.avatar}
        avatarShape={bot?.avatarShape}
        avatarColor={bot?.avatarColor}
        platformId={lead?.platform}
        isWorking={working}
        followPointer={size === 'lg' || size === 'tile'}
        size={AVATAR_SIZE[size]}
        ringClassName={ringClassName}
      />
    )
  }

  return (
    <span className={cn('relative inline-flex shrink-0 items-center justify-center', className)}>
      {face}
      {list.length > 1 && (
        <span
          aria-label={`${list.length} 位成员`}
          className={cn(
            'absolute grid place-items-center rounded-full bg-ink/55 px-1 leading-none font-semibold text-canvas tabular-nums ring-2',
            ringClassName,
            BADGE[size]
          )}
        >
          {list.length}
        </span>
      )}
    </span>
  )
}
