import { desktopCopy, desktopNotice, useDesktopLocale } from '@/lib/desktopCopy'
import { useMemo, useState } from 'react'
import { getPlatform } from '@adapters/platforms'
import {
  Plus
} from 'lucide-react'
import { PaneHeader } from '@/components/layout/PaneHeader'
import {
  ArkPromptSparkSvg,
  ArkRelayOrbSvg
} from '@/components/ui/ArkGlyphs'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { NumberStepper } from '@/components/ui/Controls'
import { TextInput } from '@/components/ui/Field'
import { GrokBotMark } from '@/components/ui/GrokBotMark'
import { PlatformGlyph } from '@/components/ui/PlatformGlyph'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import {
  supportsCollabRooms,
  type CollabRoom
} from './model'
import {
  addRoom,
  DEFAULT_ROOM_LIMIT,
  MAX_ROOM_LIMIT
} from './roomStore'
import {} from './WorkspaceTools'


export const ROOM_SCENARIOS = [
  {
    id: 'review',
    label: '方案评审',
    prompt: '请相互审阅方案，指出潜在边界问题与分歧，并推选一位成员综合输出最终定稿。'
  },
  {
    id: 'research',
    label: '联合调研',
    prompt: '请自主分工调研关键维度，交叉核实各自结论与依据，最后整合成结构化调研报告。'
  },
  {
    id: 'code-audit',
    label: '代码审查',
    prompt: '请先给出清晰技术方案，再由同伴从安全、边界条件和可维护性挑刺修订，最后输出定稿。'
  },
  {
    id: 'coauthor',
    label: '共同起草',
    prompt: '请协商分工、相互评审修订各自的草稿，达成一致后由执笔者输出最终交付版本。'
  }
] as const

/* -------------------------------------------------------------------------- */
/* Create Room Studio (Minimalist Grok Sand Stage)                            */
/* -------------------------------------------------------------------------- */

export function CreateRoom() {
  useDesktopLocale()
  const bots = useBotStore((s) => s.bots)
  const accounts = useBotStore((s) => s.accounts)
  const selectBot = useBotStore((s) => s.selectBot)
  const connectAccount = useBotStore((s) => s.connectAccount)
  const setAddBotOpen = useBotStore((s) => s.setAddBotOpen)

  const isReadyStatus = (status?: string) =>
    status === 'online' || status === 'attention' || status === 'busy'
  const onlineBots = useMemo(
    () => bots.filter((b) => supportsCollabRooms(b.platformId) && isReadyStatus(accounts[b.activeAccountId]?.status)),
    [bots, accounts]
  )
  const [ids, setIds] = useState<string[]>(() => onlineBots.slice(0, 3).map((b) => b.id))
  const [title, setTitle] = useState('')
  const [mode, setMode] = useState<CollabRoom['mode']>('auto')
  const [limit, setLimit] = useState(DEFAULT_ROOM_LIMIT)
  const [error, setError] = useState('')
  const [pokeMap, setPokeMap] = useState<Record<string, number>>({})

  const selectedBots = useMemo(
    () =>
      ids
        .map((id) => bots.find((b) => b.id === id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b)),
    [ids, bots]
  )
  const hasDuplicateNames = useMemo(
    () =>
      new Set(selectedBots.map((b) => b.name.trim().toLowerCase())).size !== selectedBots.length,
    [selectedBots]
  )

  const toggleBot = (botId: string) => {
    setError('')
    setPokeMap((prev) => ({ ...prev, [botId]: (prev[botId] ?? 0) + 1 }))
    setIds((prev) => {
      if (prev.includes(botId)) return prev.filter((id) => id !== botId)
      return [...prev, botId]
    })
  }

  const placeholderTitle =
    selectedBots.length >= 2
      ? desktopCopy("群聊名称（默认：{0}）", "Group chat name (default: {0})", [(selectedBots.map((b) => b.name).join(' · '))])
      : desktopCopy("群聊名称（选填）", "Group chat name (optional)")

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeader>
        <span />
      </PaneHeader>

      <div className="flex min-h-0 flex-1 overflow-y-auto px-6 pb-8">
        <form
          className="m-auto flex w-full max-w-[560px] animate-veil-in flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            try {
              const created = addRoom(title, ids, mode, limit)
              selectBot(created.id)
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err))
            }
          }}
        >
          {/* Living 3D Character Chorus */}
          <div className="flex flex-col items-center gap-3 pt-1 text-center">
            <div className="flex min-h-[52px] items-center justify-center gap-2">
              {selectedBots.length > 0 ? (
                selectedBots.map((b) => (
                  <span
                    key={b.id}
                    className="inline-flex animate-mark-pop rounded-2xl bg-surface p-1.5 shadow-float ring-1 ring-line"
                  >
                    <GrokBotMark
                      seed={b.id}
                      shape={b.avatarShape}
                      color={b.avatarColor}
                      followPointer
                      sizePx={38}
                    />
                  </span>
                ))
              ) : (
                <span className="grid size-12 place-items-center rounded-2xl bg-hover text-ink-muted">
                  <ArkRelayOrbSvg className="size-6" />
                </span>
              )}
            </div>
            <h1 className="text-[18px] leading-6 font-semibold tracking-tight text-ink">{desktopCopy("新建协作群聊", "New collaboration chat")}</h1>
          </div>

          {/* Clean Single Input */}
          <TextInput
            aria-label={desktopCopy("群聊名称", "Group chat name")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={placeholderTitle}
            className="h-10 rounded-xl px-3.5"
          />

          {/* Sculpted 2-Column Bot Cards */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5 text-[12px] text-ink-muted">
              <span>至少选择 2 位成员</span>
              <span className="tabular-nums">已选 {ids.length}</span>
            </div>

            {bots.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong py-8 text-center">
                <Button size="sm" variant="primary" onClick={() => setAddBotOpen(true)}>
                  <Plus />{desktopCopy(" 添加 Bot", " Add Bot")}</Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {bots.map((b) => {
                  const acc = accounts[b.activeAccountId]
                  const roomEligible = supportsCollabRooms(b.platformId)
                  const isOnline = roomEligible && isReadyStatus(acc?.status)
                  const orderIndex = ids.indexOf(b.id)
                  const checked = orderIndex >= 0
                  const platform = getPlatform(b.platformId)
                  const connectAndSelect = async () => {
                    if (!roomEligible || !b.activeAccountId || acc?.pending) return
                    await connectAccount(b.activeAccountId)
                    const nextStatus = useBotStore.getState().accounts[b.activeAccountId]?.status
                    if (isReadyStatus(nextStatus)) {
                      setIds((prev) =>
                        prev.includes(b.id) ? prev : [...prev, b.id]
                      )
                    }
                  }

                  return (
                    <div
                      key={b.id}
                      role={isOnline ? 'checkbox' : undefined}
                      aria-checked={isOnline ? checked : undefined}
                      tabIndex={isOnline ? 0 : -1}
                      onClick={() => {
                        if (isOnline) {
                          toggleBot(b.id)
                        } else {
                          void connectAndSelect()
                        }
                      }}
                      onKeyDown={(e) => {
                        if ((e.key === ' ' || e.key === 'Enter') && isOnline) {
                          e.preventDefault()
                          toggleBot(b.id)
                        }
                      }}
                      className={cn(
                        'press flex items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-all outline-none select-none',
                        checked
                          ? 'border-ink/25 bg-active/70 shadow-hairline'
                          : isOnline
                            ? 'cursor-pointer border-line bg-surface hover:border-line-strong hover:bg-hover/45'
                            : 'cursor-pointer border-line/60 bg-sunken/35 opacity-75 hover:opacity-95'
                      )}
                    >
                      <BotAvatar
                        emoji={b.emoji}
                        seed={b.id}
                        avatar={b.avatar}
                        avatarShape={b.avatarShape}
                        avatarColor={b.avatarColor}
                        platformId={b.platformId}
                        status={acc?.status ?? 'offline'}
                        pokeSignal={pokeMap[b.id] ?? 0}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium tracking-tight text-ink">
                          {b.name}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted">
                          <PlatformGlyph platform={platform} size="sm" className="size-3" />
                          <span className="truncate">
                            {platform.name}
                            {acc?.handle && acc.handle !== b.name ? ` · ${acc.handle}` : ''}
                            {!roomEligible ? ` · ${desktopCopy('暂不支持群聊', '1-1 only')}` : ''}
                          </span>
                        </span>
                      </div>

                      {isOnline ? (
                        checked ? (
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[10.5px] font-semibold text-canvas tabular-nums animate-mark-pop">
                            {orderIndex + 1}
                          </span>
                        ) : (
                          <span className="size-4.5 shrink-0 rounded-full border border-line-strong" />
                        )
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={Boolean(acc?.pending)}
                          onClick={(e) => {
                            e.stopPropagation()
                            void connectAndSelect()
                          }}
                          className="h-6.5 px-2.5 text-[11px]"
                        >
                          {acc?.pending ? desktopCopy("连接中…", "Connecting…") : desktopCopy("连接", "Connect")}
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {hasDuplicateNames && (
              <p className="px-0.5 text-[11.5px] text-ink-muted">{desktopCopy("同名成员将在创建时自动编号或按账号区分", "Members with the same name are distinguished by number or account.")}</p>
            )}
          </div>

          {/* Single-Line Mode & Turn Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5">
            <SegmentedControl<CollabRoom['mode']>
              value={mode}
              onValueChange={setMode}
              size="sm"
              aria-label={desktopCopy("发言模式", "Reply mode")}
              options={[
                { value: 'auto', label: desktopCopy("自动派人", "Auto-assign"), icon: <ArkPromptSparkSvg /> },
                { value: 'manual', label: desktopCopy("手动派人", "Manual") }
              ]}
            />
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-ink-muted">{desktopCopy("上限", "Upper limit")}</span>
              <NumberStepper
                value={limit}
                onChange={setLimit}
                min={1}
                max={MAX_ROOM_LIMIT}
                suffix={desktopCopy("轮", " rounds")}
                aria-label={desktopCopy("轮数上限", "Maximum number of rounds")}
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-center text-[12.5px] text-status-error">
              {desktopNotice(error)}
            </p>
          )}

          <div className="flex justify-center pt-1">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={ids.length < 2}
              className="min-w-44"
            >{desktopCopy("创建群聊", "Create group chat")}</Button>
          </div>
        </form>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Quiet Grok-Style Timeline Messages                                         */
/* -------------------------------------------------------------------------- */

