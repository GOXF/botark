import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { BotAvatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useBotStore } from '@/store/botStore'
import type { MemberStatus } from './memberStatus'
import { activityRows, activityTitle, roomAsksAnchor } from './roomActivity'
import type { RoomMember } from './model'
import { MemberStatusChip } from './RoomMemberStatus'

const COLLAPSED_KEY = 'botark:room-activity-collapsed'

function readCollapsed(): boolean {
  try { return localStorage.getItem(COLLAPSED_KEY) === '1' } catch { return false }
}

/**
 * GOXF v25: who in the group is working, needs you or just finished — also when
 * they work in their own conversations rather than speak here. Sits on the composer.
 */
export function RoomActivityStrip({ members, statuses }: { members: RoomMember[]; statuses: Record<string, MemberStatus | undefined> }) {
  useDesktopLocale()
  const bots = useBotStore((s) => s.bots)
  const selectBot = useBotStore((s) => s.selectBot)
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const rows = activityRows(members, statuses)
  if (!rows.length) return null

  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0') } catch { /* storage full: the choice holds this session */ }
  }
  const handle = (botId: string) => {
    const anchor = document.getElementById(roomAsksAnchor(botId))
    if (anchor?.firstElementChild) anchor.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    else selectBot(botId)
  }

  return (
    <section aria-label={desktopCopy('成员动态', 'Member activity')}
      className="rounded-2xl border border-line bg-surface px-3 py-2 shadow-hairline">
      <button type="button" onClick={toggle} aria-expanded={!collapsed}
        className="flex w-full items-center justify-between gap-2 text-left text-[12px] text-ink-secondary">
        <span className="min-w-0 truncate font-medium">{activityTitle(rows)}</span>
        <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted">
          {collapsed ? desktopCopy('展开', 'Expand') : desktopCopy('收起', 'Collapse')}
          <ChevronDown aria-hidden className={cn('size-3.5 transition-transform', !collapsed && 'rotate-180')} />
        </span>
      </button>
      {!collapsed && (
        <ul className="mt-1 flex max-h-40 flex-col overflow-y-auto">
          {rows.map(({ member: m, status }) => {
            const bot = bots.find((b) => b.id === m.botId)
            const waiting = status.column === 'wait'
            return (
              <li key={m.botId} className="flex items-center gap-2 py-1">
                <BotAvatar emoji={bot?.emoji ?? '🤖'} seed={bot?.id ?? m.botId} avatar={bot?.avatar}
                  avatarShape={bot?.avatarShape} avatarColor={bot?.avatarColor} platformId={m.platform}
                  isWorking={status.column === 'run'} size="xs" />
                <span className="max-w-[40%] shrink-0 truncate text-[13px] font-medium text-ink" title={m.name}>{m.name}</span>
                <MemberStatusChip column={status.column} />
                <span title={status.line}
                  className={cn('min-w-0 flex-1 truncate text-[12px]', status.column === 'run' ? 'shimmer-text' : 'text-ink-secondary')}>
                  {status.line}
                </span>
                {bot && (
                  <button type="button" onClick={() => (waiting ? handle(bot.id) : selectBot(bot.id))}
                    className="press shrink-0 rounded-full bg-hover px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:bg-active hover:text-ink">
                    {waiting ? desktopCopy('去处理', 'Handle') : desktopCopy('打开', 'Open')}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
