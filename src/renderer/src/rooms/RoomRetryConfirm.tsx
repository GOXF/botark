import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { desktopCopy } from '@/lib/desktopCopy'

/**
 * GOXF: a retry of a message that may already have arrived (roomDeliveryKind.ts
 * "uncertain") asks first, since the member could get it twice.
 */
export function useUncertainRetry() {
  const [pending, setPending] = useState<{ name: string; run: () => void }>()
  const ask = (uncertain: boolean, name: string, run: () => void) => (uncertain ? setPending({ name, run }) : run())
  const dialog = (
    <Dialog
      open={Boolean(pending)}
      onOpenChange={(open) => { if (!open) setPending(undefined) }}
      title={desktopCopy("再发一次给 @{0}？", "Send to @{0} again?", [pending?.name ?? ''])}
      className="w-[min(92vw,380px)]"
      footer={
        <>
          <Button size="sm" variant="secondary" onClick={() => setPending(undefined)}>{desktopCopy("先等等", "Wait")}</Button>
          <Button size="sm" variant="primary" onClick={() => { pending?.run(); setPending(undefined) }}>
            {desktopCopy("仍要重试", "Retry anyway")}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-5 text-ink-secondary">
        {desktopCopy(
          "这条可能已经发出，只是平台没确认。再发一次，{0} 可能收到两遍。它的回复如果晚到，会自动补进群里。",
          "This may have gone out; the platform just didn’t confirm it. Sending again could reach {0} twice. A late reply is added to the group on its own.",
          [pending?.name ?? '']
        )}
      </p>
    </Dialog>
  )
  return { ask, dialog }
}
