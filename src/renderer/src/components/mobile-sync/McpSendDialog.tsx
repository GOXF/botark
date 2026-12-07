import { useEffect, useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Dialog } from '@/components/ui/Dialog'
import { desktopCopy } from '@/lib/desktopCopy'

/** GOXF #96 (mock p96-d2): shown the first time MCP access goes to 「可发消息」 on this computer. */

const KEY = 'goxf.mcp.sendConfirmed.v1'

export function mcpSendConfirmedBefore(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function rememberMcpSendConfirmed(): void {
  try { localStorage.setItem(KEY, '1') } catch { /* asks again next time */ }
}

export function McpSendDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: (askEach: boolean) => void }) {
  const [askEach, setAskEach] = useState(true)
  useEffect(() => { if (open) setAskEach(true) }, [open])
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (!o) onCancel() }}
      title={desktopCopy('允许外部 AI 替你发消息？', 'Let external AIs send for you?')}
      className="w-[min(92vw,420px)]"
      footer={<>
        <Button variant="secondary" onClick={onCancel}>{desktopCopy('取消', 'Cancel')}</Button>
        <Button variant="primary" onClick={() => onConfirm(askEach)} data-mcp-send-confirm>{desktopCopy('打开', 'Turn on')}</Button>
      </>}
    >
      <div className="flex flex-col gap-3">
        <p className="flex items-start gap-2 text-[13px] leading-5 text-ink-secondary">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-status-attention" />
          {desktopCopy(
            '打开后，持有口令的 AI 能给任何 Bot 发消息、再发一次、撤回。登录、切换账号、右侧画布和云浏览器它都碰不到。',
            'With the token, an AI can send, resend and recall messages to any bot. It cannot log in, switch accounts, or touch the canvas or cloud browser.'
          )}
        </p>
        <label className="flex items-center gap-2 text-[13px] text-ink">
          <SwitchPill size="sm" checked={askEach} onCheckedChange={setAskEach} aria-label={desktopCopy('每条先问我', 'Ask me each time')} />
          {desktopCopy('每条先问我（建议保持打开）', 'Ask me each time (recommended)')}
        </label>
      </div>
    </Dialog>
  )
}
