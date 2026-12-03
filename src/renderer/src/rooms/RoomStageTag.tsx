import { FileText, Repeat2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { stageLabel, type WorkflowStage } from './roomWorkflow'

/** GOXF v32：成员名后的阶段小标签；定稿用强调色，其余中性。 */
export function RoomStageTag({ stage }: { stage?: WorkflowStage }) {
  if (!stage) return null
  return (
    <span className={cn(
      'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium',
      stage.kind === 'final' ? 'bg-accent-50 text-accent-700 dark:text-accent-400' : 'bg-sunken text-ink-secondary'
    )}>{stageLabel(stage)}</span>
  )
}

/** 气泡下一行：前稿走附件 / 被截断、接力只收到前 600 字。 */
export function RoomStageNote({ stage }: { stage?: WorkflowStage }) {
  if (!stage?.note) return null
  const Icon = stage.kind === 'relay' ? Repeat2 : FileText
  return (
    <span className="mt-1 inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">
      <Icon className="size-3" aria-hidden />{stage.note}
    </span>
  )
}
