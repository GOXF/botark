/**
 * GOXF: generic card for Muse presentation kinds without their own renderer
 * (external links, navigation, invites, letters, …): title, text and one button.
 * A link opens inside the bot's signed-in partition; no link opens the Muse web view.
 */
import { ArrowUpRight } from 'lucide-react'
import type { ChatRichWidget } from '@/types'
import { getBridge } from '@/lib/bridge'
import { useBotStore } from '@/store/botStore'

type InfoCard = Extract<ChatRichWidget, { kind: 'info_card' }>

export function MuseInfoCard({ widget, accountId }: { widget: InfoCard; accountId: string }) {
  const openWebSessionAt = useBotStore((s) => s.openWebSessionAt)
  const open = () => {
    if (widget.url) void getBridge()?.webViews?.openInPartition?.({ accountId, url: widget.url, title: widget.title })
    else openWebSessionAt(null)
  }
  return (
    <li className="max-w-md rounded-2xl border border-line/80 bg-surface p-3.5 shadow-soft" data-muse-kind={widget.sourceKind}>
      <p className="break-words text-[13px] font-medium text-ink">{widget.title}</p>
      {widget.subtitle && <p className="mt-0.5 text-[12px] text-ink-muted">{widget.subtitle}</p>}
      {widget.body && <p className="mt-1.5 whitespace-pre-wrap text-[12.5px] leading-5 text-ink-secondary">{widget.body}</p>}
      <button
        type="button"
        onClick={open}
        className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-hover px-3 py-1 text-[12px] font-medium text-accent-600 hover:bg-active"
      >
        {widget.buttonLabel || (widget.url ? '打开' : '在 Muse 网页查看')}
        <ArrowUpRight className="size-3.5" aria-hidden />
      </button>
    </li>
  )
}
