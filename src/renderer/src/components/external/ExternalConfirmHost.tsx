import { useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { setExternalConfirmHandler, type ExternalConfirmRequest } from '@adapters/external/confirmGate'
import { cliFingerprint, type ExternalCliConfig } from '@shared/externalAgents'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { getBridge } from '@/lib/bridge'
import { useBotStore } from '@/store/botStore'
import { ArgChip, CliForm, type FormStatus } from './ExternalForms'
import { errorText } from './ExternalConnectStep'
import { cliDraft, cliValuesFrom, commandChips, type CliFormValues } from './externalForm'

/**
 * GOXF 外部成员 · v33 ④⑤: before a local command runs for the first time (or
 * after its command line changed), ask here. 允许 records the approval of
 * exactly the shown command line in main; 拒绝 / closing skips this turn;
 * 编辑命令 saves a new command line and asks again.
 */
interface Pending extends ExternalConfirmRequest {
  resolve: (approved: boolean) => void
  /** Approved before, then changed: 「需要重新允许」. */
  changed: boolean
}

export function ExternalConfirmHost() {
  const [queue, setQueue] = useState<Pending[]>([])
  const [editing, setEditing] = useState(false)
  const [status, setStatus] = useState<FormStatus>({})
  const queueRef = useRef(queue)
  queueRef.current = queue

  useEffect(() => {
    const off = setExternalConfirmHandler((request) => new Promise<boolean>((resolve) => {
      setQueue((q) => [...q, { ...request, resolve, changed: Boolean(request.config.confirmedAt) }])
    }))
    return () => {
      off()
      for (const item of queueRef.current) item.resolve(false)
    }
  }, [])

  const current = queue[0]
  const botName = useBotStore((s) => current ? s.bots.find((b) => b.accountIds.includes(current.accountId))?.name : undefined)

  const settle = (approved: boolean) => {
    if (!current) return
    current.resolve(approved)
    setQueue((q) => q.slice(1))
    setEditing(false)
    setStatus({})
  }

  const allow = async () => {
    const api = getBridge()?.external
    if (!current || !api) return
    setStatus({ busy: true })
    try {
      await api.confirmCommand(current.accountId, cliFingerprint(current.config))
      settle(true)
    } catch (error) {
      setStatus({ error: errorText(error) })
    }
  }

  const saveEdit = async (values: CliFormValues) => {
    const api = getBridge()?.external
    if (!current || !api) return
    const built = cliDraft(values, getBridge()?.platform)
    if (!built.ok) { setStatus({ error: built.error }); return }
    setStatus({ busy: true })
    try {
      const next = await api.configure(current.accountId, built.draft)
      if (next.kind !== 'cli') return
      const config: ExternalCliConfig = next
      if (!next.needsConfirm) { settle(true); return }
      setQueue((q) => q.map((item, i) => (i === 0 ? { ...item, config, changed: true } : item)))
      setEditing(false)
      setStatus({})
    } catch (error) {
      setStatus({ error: errorText(error) })
    }
  }

  const title = editing ? '编辑命令' : current?.changed ? '命令改过了，需要重新允许' : '第一次在本机运行这个命令，允许吗？'
  return (
    <Dialog
      open={Boolean(current)}
      onOpenChange={(open) => { if (!open && !status.busy) settle(false) }}
      title={title}
      className="w-[min(92vw,480px)]"
    >
      {current && editing && (
        <CliForm
          key={cliFingerprint(current.config)}
          initial={cliValuesFrom({ ...current.config, needsConfirm: true })}
          editing
          status={status}
          onSubmit={(values) => void saveEdit(values)}
        />
      )}
      {current && !editing && <ConfirmBody config={current.config} name={botName ?? current.config.name} />}
      {current && !editing && (
        <div className="flex flex-col gap-2 pt-3">
          {status.error && <p className="text-[12px] text-status-error" role="alert">{status.error}</p>}
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={status.busy} onClick={() => settle(false)}>拒绝</Button>
            <Button variant="secondary" size="sm" disabled={status.busy} onClick={() => { setStatus({}); setEditing(true) }}>编辑命令</Button>
            <Button variant="primary" size="sm" disabled={status.busy} onClick={() => void allow()}>允许运行</Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function ConfirmBody({ config, name }: { config: ExternalCliConfig; name: string }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-status-attention" aria-hidden />
        <p className="text-[12px] text-ink-muted">
          「{name}」允许后，在群里或单聊被叫到时会直接运行；命令、参数或目录一改就会再问。拒绝 = 这一轮跳过，不运行。
        </p>
      </div>
      <div className="flex flex-col gap-1.5 rounded-lg bg-sunken p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {commandChips(config).map((chip, i) => (
            <ArgChip key={`${i}:${chip.text}`} prompt={chip.prompt}>{chip.text}</ArgChip>
          ))}
        </div>
        <p className="text-[12px] text-ink-secondary">
          目录：{config.cwd ? <span className="font-mono">{config.cwd}</span> : '所在群的工作区（默认）'} · 超时 {Math.round(config.timeoutMs / 1000)} 秒 · 不经过命令行解释器
        </p>
      </div>
    </div>
  )
}
