import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { Loader2, LogIn, PlugZap } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import type { ConnectionStatus } from '@adapters/types'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import type { RoomMember } from './model'
import { loginKind, offlineMembers } from './roomConnection'


/** GOXF: the same sign-in entry as one-to-one chats; also used by the member card (#66). */
export function signIn(member: RoomMember, status: ConnectionStatus | undefined) {
  const store = useBotStore.getState()
  const id = member.accountId
  const kind = loginKind(member.platform)
  if (kind === 'settings') {
    store.setSettingsOpen(true, 'gemini-accounts')
    return
  }
  // An account in error retries its connection first, as the one-to-one notice does.
  if (kind === 'connect' || status === 'error') {
    void store.connectAccount(id)
    return
  }
  switch (member.platform) {
    case 'meta-muse': return void store.openMuseLogin(id)
    case 'grok': return void store.openGrokLogin(id)
    case 'hark': return void store.openHarkLogin(id)
    case 'dot': return void store.openDotLogin(id)
    case 'antigravity': return void store.openAntigravityLogin(id)
    case 'cue': return void store.openCueLogin(id, false)
    default: return void store.connectAccount(id)
  }
}

/** GOXF: above the group composer, the members that cannot answer now, each with its sign-in. */
export function RoomConnectionNotice({ members }: { members: RoomMember[] }) {
  useDesktopLocale()
  const accounts = useBotStore(useShallow((s) => Object.fromEntries(members.map((m) => [m.accountId, s.accounts[m.accountId]]))))
  const offline = offlineMembers(members, accounts)
  if (!offline.length) return null
  return (
    <div role="status" className="mb-2 flex animate-step-in flex-col gap-1.5 rounded-xl border border-line bg-surface px-3 py-2">
      <p className="flex items-center gap-1.5 text-[13px] text-ink">
        <PlugZap className="size-4 shrink-0 text-ink-muted" aria-hidden />
        {desktopCopy("这些成员掉线或没登录，点名他们会失败：", "These members are offline or signed out; messages to them will fail:")}
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {offline.map((member) => {
          const account = accounts[member.accountId]
          const error = account?.status === 'error'
          const kind = loginKind(member.platform)
          return (
            <li key={member.botId} className="flex items-center gap-1.5 rounded-full bg-sunken py-0.5 pr-0.5 pl-2.5 text-[12px]">
              <span className={cn('truncate', error ? 'text-status-error-ink' : 'text-ink-secondary')} title={account?.statusDetail}>
                @{member.name}
                {!account ? desktopCopy("（账号已移除）", " (account removed)") : error ? desktopCopy("（连接出错）", " (connection error)") : ''}
              </span>
              {account && (
                <Button size="sm" variant="secondary" disabled={account.pending} onClick={() => signIn(member, account.status)}>
                  {account.pending ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
                  {account.pending
                    ? desktopCopy("连接中", "Connecting")
                    : error ? desktopCopy("重试", "Try again")
                      : kind === 'settings' ? desktopCopy("去配置", "Configure")
                        : kind === 'browser' ? desktopCopy("去登录", "Sign in") : desktopCopy("连接", "Connect")}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
