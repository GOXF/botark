import { BotAvatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import type { RoomMember } from './model'

export interface RoomAvatarClusterProps {
  members: ReadonlyArray<RoomMember>
  /** A member speaking makes the lead avatar animate. */
  speakingName?: string
  /** Overrides speakingName: whether anyone in the group is speaking. */
  speaking?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg'
  ringClassName?: string
  className?: string
}

const AVATAR_SIZE = { xs: 'sm', sm: 'sm', md: 'md', lg: 'lg' } as const

const BADGE = {
  xs: '-right-1 -bottom-0.5 h-3.5 min-w-3.5 text-[9px]',
  sm: '-right-1 -bottom-0.5 h-3.5 min-w-3.5 text-[9px]',
  md: '-right-1 -bottom-0.5 h-4 min-w-4 text-[10px]',
  lg: '-right-0.5 bottom-0 h-6 min-w-6 text-[12px]'
} as const

/**
 * GOXF: a group chat shows one avatar like a conversation row — the first
 * member, plus a member-count badge (same as the sidebar), everywhere.
 */
export function RoomAvatarCluster({
  members,
  speakingName,
  speaking,
  size = 'sm',
  ringClassName = 'ring-main',
  className
}: RoomAvatarClusterProps) {
  const list = Array.isArray(members) ? members : []
  const lead = list[0]
  const bot = useBotStore((s) => (lead ? s.bots.find((b) => b.id === lead.botId) : undefined))
  const working = speaking ?? Boolean(speakingName && list.some((m) => m.name === speakingName))

  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      <BotAvatar
        emoji={bot?.emoji ?? '🤖'}
        seed={bot?.id ?? lead?.botId ?? 'room'}
        avatar={bot?.avatar}
        avatarShape={bot?.avatarShape}
        avatarColor={bot?.avatarColor}
        platformId={lead?.platform}
        isWorking={working}
        followPointer={size === 'lg'}
        size={AVATAR_SIZE[size]}
        ringClassName={ringClassName}
      />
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
