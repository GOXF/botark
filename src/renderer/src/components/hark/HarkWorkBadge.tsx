import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { HarkProjectWork } from '@/lib/harkWork'

/** GOXF: Hark-style state per project: spinner "工作中", amber "完成" until opened. */
export function WorkDot({ work, current }: { work?: HarkProjectWork; current: boolean }) {
  if (work?.working) return <Loader2 aria-hidden className="size-3 shrink-0 animate-spin text-status-busy" />
  return (
    <span
      className={cn(
        'size-1.5 shrink-0 rounded-full',
        work?.doneAt ? 'bg-status-attention' : current ? 'bg-accent-600' : 'bg-ink-faint'
      )}
    />
  )
}

export function WorkLabel({ work }: { work?: HarkProjectWork }) {
  if (work?.working) return <span className="shrink-0 text-[10.5px] font-medium text-status-busy-ink">工作中</span>
  if (work?.doneAt) return <span className="shrink-0 text-[10.5px] font-medium text-status-attention-ink">完成</span>
  return null
}
