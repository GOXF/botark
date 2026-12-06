import { CircleCheck, CircleX, FileText, Repeat2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { stageLabel, stageVerdict, type WorkflowStage } from './roomWorkflow'

const CHIP = 'inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium [&_svg]:size-3'

/** GOXF v32：成员名后的阶段小标签；定稿用强调色，其余中性。#76：审阅 / 复验后再加结论小胶囊。 */
export function RoomStageTag({ stage, text = '' }: { stage?: WorkflowStage; text?: string }) {
  if (!stage) return null
  return (
    <>
      <span className={cn(CHIP,
        stage.kind === 'final' ? 'bg-accent-50 text-accent-700 dark:text-accent-400' : 'bg-sunken text-ink-secondary'
      )}>{stageLabel(stage)}</span>
      <RoomVerdictChip stage={stage} text={text} />
    </>
  )
}

/** GOXF #76：通过（绿）/ 不通过（红）/ 未给结论（灰）；解析复用 reviewVerdict。 */
function RoomVerdictChip({ stage, text }: { stage: WorkflowStage; text: string }) {
  const verdict = stageVerdict(stage, text)
  if (!verdict) return null
  if (verdict === 'pass') return <span className={cn(CHIP, 'bg-status-online/10 text-status-online-ink')}><CircleCheck aria-hidden />通过</span>
  if (verdict === 'fail') return <span className={cn(CHIP, 'bg-status-error/10 text-status-error-ink')}><CircleX aria-hidden />不通过</span>
  return <span className={cn(CHIP, 'bg-sunken text-ink-secondary')}>未给结论</span>
}

/** 气泡下一行：前稿走附件 / 被截断、接力只收到前 600 字；#76 没写结论时说明按通过处理。 */
export function RoomStageNote({ stage, text = '' }: { stage?: WorkflowStage; text?: string }) {
  if (!stage) return null
  const missing = stageVerdict(stage, text) === 'none'
  if (!stage.note && !missing) return null
  const Icon = stage.kind === 'relay' ? Repeat2 : FileText
  return (
    <>
      {stage.note && (
        <span className="mt-1 inline-flex items-center gap-1 px-1 text-[11px] text-ink-muted">
          <Icon className="size-3" aria-hidden />{stage.note}
        </span>
      )}
      {missing && <span className="mt-1 block px-1 text-[11px] text-ink-muted">没有写「结论：通过 / 不通过」，按通过处理</span>}
    </>
  )
}
