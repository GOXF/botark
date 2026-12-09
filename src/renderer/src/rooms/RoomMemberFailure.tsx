/**
 * GOXF #66（效果图 v39-room-failure）：右栏成员区「最近一次失败」。
 * 成员名后一个失败类型胶囊（白名单文字，不显示平台原文），下面一行建议，按类型给处理按钮：
 * 登录过期 → 重新登录（与单聊、群输入框上方相同的登录入口），临时出错 → 重试（只让该成员重答那一条）。
 * 该成员下次成功回复后自动消失（memberFailure.ts）。
 */
import { useState, type ReactNode } from 'react'
import { KeyRound, LogIn, RefreshCw, Replace, ShieldAlert, TriangleAlert, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useBotStore } from '@/store/botStore'
import { FAILURE_LABEL, failureAdvice, type FailureKind } from './failureKind'
import { failureAction, failureTone, type MemberFailure } from './memberFailure'
import type { RoomMember } from './model'
import { signIn } from './RoomConnectionNotice'
import { loginKind } from './roomConnection'
import { RoomRebindDialog } from './RoomRebindDialog'
import { retryRoomMember } from './roomRetry'
import { useRooms } from './roomStore'

const LABEL_EN: Record<FailureKind, string> = {
  quota: 'Out of quota',
  'rate-limit': 'Rate limited',
  auth: 'Signed out',
  restricted: 'Account restricted',
  transient: 'Network or platform error',
  app: 'No answer',
  unknown: 'Error'
}

const ADVICE_EN: Partial<Record<FailureKind, string>> = {
  auth: 'Sign this account in again, then send',
  'rate-limit': 'Wait a moment, then try again',
  quota: 'Wait for the quota to reset, or ask another member',
  restricted: 'Check the account on the platform’s website',
  transient: 'You can send it again'
}

const ICON: Partial<Record<FailureKind, ReactNode>> = {
  quota: <TriangleAlert aria-hidden />,
  auth: <KeyRound aria-hidden />,
  restricted: <ShieldAlert aria-hidden />,
  transient: <WifiOff aria-hidden />
}

/** 白名单文字（中文取 failureKind.ts 的 FAILURE_LABEL）。 */
export function failureLabel(kind: FailureKind): string {
  return desktopCopy(FAILURE_LABEL[kind], LABEL_EN[kind])
}

/** 成员名后的失败类型胶囊。 */
export function MemberFailureChip({ kind }: { kind: FailureKind }) {
  useDesktopLocale()
  const tone = failureTone(kind)
  return (
    <span
      data-testid="member-failure"
      className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium [&_svg]:size-3',
        tone === 'neutral' && 'bg-sunken text-ink-secondary',
        tone === 'warn' && 'bg-status-attention/12 text-status-attention-ink',
        tone === 'bad' && 'bg-status-error/10 text-status-error-ink')}
    >
      {ICON[kind]}{failureLabel(kind)}
    </span>
  )
}

/** 建议一行 + 处理按钮；这一类没有建议时返回 null（调用方照常显示状态行）。 */
export function MemberFailureAdvice({ roomId, member, failure }: { roomId: string; member: RoomMember; failure: MemberFailure }) {
  useDesktopLocale()
  const speaking = useRooms((s) => Boolean(s.speakers[roomId]))
  const account = useBotStore((s) => s.accounts[member.accountId])
  const [rebinding, setRebinding] = useState(false)
  const zh = failureAdvice(failure.kind)
  if (!zh) return null
  // GOXF #84：额度 / 限流 / 登录 / 受限时，可以换一个 Bot 接手这个座位。
  const canRebind = failure.kind !== 'transient'
  const action = failureAction(failure.kind)
  const login = loginKind(member.platform)
  return (
    <div className="flex flex-col items-start gap-1.5">
      <p className="text-[12px] text-ink-muted">{desktopCopy(zh, ADVICE_EN[failure.kind] ?? zh)}</p>
      <div className="flex flex-wrap gap-1.5">
      {action === 'login' && account && (
        <Button size="sm" disabled={account.pending} onClick={() => signIn(member, account.status)}>
          <LogIn aria-hidden />
          {login === 'settings' ? desktopCopy('去配置', 'Configure')
            : login === 'browser' ? desktopCopy('重新登录', 'Sign in again') : desktopCopy('重新连接', 'Reconnect')}
        </Button>
      )}
      {canRebind && (
        <Button size="sm" disabled={speaking} onClick={() => setRebinding(true)}
          title={speaking ? desktopCopy('这一轮还在进行，结束或停止后再换', 'Wait for this round to finish or stop it first') : undefined}>
          <Replace aria-hidden />{desktopCopy('换一个 Bot 接手', 'Hand over to another Bot')}
        </Button>
      )}
      {action === 'retry' && (
        <Button
          size="sm"
          disabled={speaking}
          title={speaking
            ? desktopCopy('这一轮还在进行，结束或停止后再重试', 'Wait for this round to finish or stop it first')
            : desktopCopy('只让 @{0} 再回答这一条', 'Ask only @{0} to answer this again', [member.name])}
          onClick={() => retryRoomMember(roomId, { messageId: failure.messageId, botId: member.botId })}
        >
          <RefreshCw aria-hidden />{desktopCopy('重试', 'Retry')}
        </Button>
      )}
      </div>
      {rebinding && <RoomRebindDialog roomId={roomId} botId={member.botId} open onOpenChange={setRebinding} />}
    </div>
  )
}
