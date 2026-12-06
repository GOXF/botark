import type { ReactNode } from 'react'
import { AlertCircle, CircleHelp, Quote, RotateCw, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

/**
 * v34：发出后、平台确认前超时或断线（PR #61）。
 * 左 = 现在：记成「未送达」，红字 + 重试，点了 Bot 可能收到两遍。
 * 右 = 方案：灰字「可能已送达，未确认」+ 问号图标；点重试先弹一句确认；迟到的回复照样补进群。
 */
const metaButton = 'press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] text-ink-muted hover:bg-hover hover:text-ink'
const retryButton = 'inline-flex items-center gap-1 rounded-full px-1 text-[11px] font-medium underline-offset-2 hover:underline'

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[560px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function Notice({ text, retry }: { text: string; retry: string }) {
  return (
    <div className="flex items-center justify-center gap-2 text-[12px] text-ink-muted">
      <span>{text}</span>
      <span className={cn(retryButton, retry)}><RotateCw className="size-3" aria-hidden /> 重试</span>
    </div>
  )
}

function Human({ plan }: { plan: boolean }) {
  return (
    <div className="flex w-full flex-col items-end gap-1">
      <div className="max-w-[76%] rounded-[20px] bg-bubble-user px-4 py-2.5 text-[14px] leading-[22px] break-words text-main">@Muse 把上周的周报整理成三段</div>
      <div className="flex flex-wrap items-center justify-end gap-1 px-1">
        <span className="px-1 text-[11.5px] text-ink-muted tabular-nums">20:14</span>
        <span className={metaButton}><Quote className="size-3" aria-hidden /> 引用</span>
        <span className={metaButton}><Undo2 className="size-3" aria-hidden /> 撤回</span>
        {plan ? (
          <span title="等待确认超时" className="inline-flex items-center gap-1.5 px-1 text-[11px] text-ink-secondary">
            <CircleHelp className="size-3" aria-hidden /> 可能已送达，未确认（等待确认超时）
            <span className={cn(retryButton, 'text-ink-secondary')}><RotateCw className="size-3" aria-hidden /> 重试</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-1 text-[11px] text-status-attention-ink">
            <AlertCircle className="size-3" aria-hidden /> 未送达：等待确认超时
            <span className={cn(retryButton, 'text-status-attention-ink')}><RotateCw className="size-3" aria-hidden /> 重试</span>
          </span>
        )}
      </div>
    </div>
  )
}

function Confirm() {
  return (
    <div className="ml-auto flex w-[340px] flex-col gap-3 rounded-2xl border border-line bg-main p-4 shadow-pop">
      <div className="text-[13px] font-medium text-ink">再发一次给 @Muse？</div>
      <p className="text-[12px] leading-5 text-ink-secondary">这条可能已经发出，只是平台没确认。再发一次，Muse 可能收到两遍。它的回复如果晚到，会自动补进群里。</p>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="secondary">先等等</Button>
        <Button size="sm" variant="primary">仍要重试</Button>
      </div>
    </div>
  )
}

export function V34RoomUncertainMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="群聊 · 现在">
          <Human plan={false} />
          <Notice text="Muse 本轮未送达。" retry="text-status-attention-ink" />
        </Column>
        <Column title="群聊 · 方案：可能已送达，重试先确认">
          <Human plan />
          <Notice text="Muse 本轮可能已送达，未确认。" retry="text-ink-secondary" />
          <Confirm />
        </Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">右下是点「重试」后弹出的确认。真没发出去（未连接、账号不存在）仍显示原来的「未送达」，不弹确认。</p>
    </div>
  )
}
