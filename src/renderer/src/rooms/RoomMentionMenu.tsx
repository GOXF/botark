import { desktopCopy } from '@/lib/desktopCopy'
import { BotAvatar } from '@/components/ui/Avatar'
import { MENU_SURFACE } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import type { RoomMember } from './model'

export { mentionCandidatesFor, withMention } from './roomMention'

export function RoomMentionMenu({ candidates, cursor, onHover, onPick }: {
  candidates: RoomMember[]
  cursor: number
  onHover: (index: number) => void
  onPick: (name: string) => void
}) {
  const bots = useBotStore((s) => s.bots)
  if (!candidates.length) return null
  return (
    <div
      role="listbox"
      aria-label={desktopCopy("提及成员", "Mention members")}
      className={cn('absolute bottom-full left-2 z-30 mb-2 flex w-64 flex-col gap-0.5 p-1.5', MENU_SURFACE, 'animate-pop-lift')}
    >
      {candidates.map((m, idx) => {
        const bot = bots.find((b) => b.id === m.botId)
        const active = idx === cursor
        return (
          <button
            key={m.botId}
            type="button"
            role="option"
            aria-selected={active}
            onMouseEnter={() => onHover(idx)}
            onClick={() => onPick(m.name)}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors',
              active ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover'
            )}
          >
            <BotAvatar
              emoji={bot?.emoji ?? '🤖'}
              seed={bot?.id ?? m.botId}
              avatar={bot?.avatar}
              avatarShape={bot?.avatarShape}
              avatarColor={bot?.avatarColor}
              platformId={m.platform}
              size="xs"
            />
            <span className="min-w-0 flex-1 truncate font-medium text-ink">{m.name}</span>
          </button>
        )
      })}
    </div>
  )
}
