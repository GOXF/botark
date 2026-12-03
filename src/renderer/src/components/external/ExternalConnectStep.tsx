import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Globe, SquareTerminal } from 'lucide-react'
import { decodeExternalError } from '@adapters/external/ExternalAdapter'
import { requestExternalConfirm } from '@adapters/external/confirmGate'
import type { ExternalKind, ExternalPublicConfig } from '@shared/externalAgents'
import { createId } from '@shared/id'
import { getBridge } from '@/lib/bridge'
import { ApiForm, CliForm, type FormStatus } from './ExternalForms'
import { API_DEFAULTS, CLI_DEFAULTS, apiDraft, cliDraft, type ApiFormValues, type CliFormValues } from './externalForm'

/** GOXF 外部成员 in the add-bot dialog: the two picker rows and the form step. */

const TEST_PROMPT = '这是一次连接测试，请只回复「OK」。'

export const EXTERNAL_KIND_TITLES: Record<ExternalKind, string> = { openai: '外部 API', cli: '本地命令' }

export function errorText(error: unknown): string {
  return decodeExternalError(error).message || '出错了'
}

function ExtGlyph({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-700 ring-1 ring-line dark:text-accent-400 [&_svg]:size-[18px]">
      {children}
    </span>
  )
}

function Row({ icon, name, hint, onClick }: { icon: ReactNode; name: string; hint: string; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="group press flex h-12 w-full items-center gap-3 rounded-xl px-2.5 text-left outline-none transition-colors duration-120 hover:bg-hover focus-visible:bg-hover focus-visible:ring-1 focus-visible:ring-line-strong active:bg-active"
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-ink">{name}</span>
          <span className="block truncate text-[12px] text-ink-muted">{hint}</span>
        </span>
        <ChevronRight className="size-4 text-ink-faint opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
      </button>
    </li>
  )
}

/** The 「外部成员」 group under the platform list (desktop only: it runs in main). */
export function ExternalPlatformRows({ onPick, available = Boolean(getBridge()?.external) }: {
  onPick: (kind: ExternalKind) => void
  /** Defaults to "the desktop bridge is there"; the screenshot mock forces it on. */
  available?: boolean
}) {
  if (!available) return null
  return (
    <>
      <p className="mt-3 mb-1 px-2.5 text-[11px] font-medium text-ink-muted">外部成员</p>
      <ul className="flex flex-col gap-0.5" aria-label="外部成员">
        <Row icon={<ExtGlyph><Globe /></ExtGlyph>} name="外部 API" hint="OpenAI 兼容接口 · 填地址、模型和 Key" onClick={() => onPick('openai')} />
        <Row icon={<ExtGlyph><SquareTerminal /></ExtGlyph>} name="本地命令" hint="本机命令行工具 · 如 claude -p" onClick={() => onPick('cli')} />
      </ul>
    </>
  )
}

/**
 * Configure a new external member under its own account id. A config saved
 * by 测试连接 / 试运行 but never added is removed again when the step closes.
 */
export function ExternalConnectStep({
  kind, onCreated
}: {
  kind: ExternalKind
  onCreated: (accountId: string, config: ExternalPublicConfig) => void
}) {
  const accountId = useRef(createId('ext')).current
  const saved = useRef(false)
  const kept = useRef(false)
  const live = useRef(true)
  const running = useRef<string | null>(null)
  const [status, setStatus] = useState<FormStatus>({})

  useEffect(() => () => {
    live.current = false
    const api = getBridge()?.external
    if (running.current) void api?.cancel(accountId, running.current).catch(() => undefined)
    if (saved.current && !kept.current) void api?.remove(accountId).catch(() => undefined)
  }, [accountId])

  const save = async (values: ApiFormValues | CliFormValues): Promise<ExternalPublicConfig | undefined> => {
    const api = getBridge()?.external
    if (!api) { setStatus({ error: '外部成员需要桌面版' }); return undefined }
    const built = kind === 'openai'
      ? apiDraft(values as ApiFormValues)
      : cliDraft(values as CliFormValues, getBridge()?.platform)
    if (!built.ok) { setStatus({ error: built.error }); return undefined }
    const config = await api.configure(accountId, built.draft)
    saved.current = true
    return config
  }

  const submit = async (values: ApiFormValues | CliFormValues) => {
    setStatus({ busy: true })
    try {
      const config = await save(values)
      if (!config || !live.current) return
      kept.current = true
      onCreated(accountId, config)
    } catch (error) {
      if (live.current) setStatus({ error: errorText(error) })
    }
  }

  const test = async (values: ApiFormValues | CliFormValues) => {
    setStatus({ busy: true, note: kind === 'cli' ? '正在试运行…' : '正在测试连接…' })
    try {
      const config = await save(values)
      const api = getBridge()?.external
      if (!config || !api || !live.current) return
      if (config.kind === 'cli' && config.needsConfirm) {
        const asked = requestExternalConfirm({ accountId, config })
        if (!asked) { setStatus({ error: '无法弹出运行确认，请重开窗口后再试' }); return }
        if (!(await asked)) { if (live.current) setStatus({ note: '已取消试运行' }); return }
      }
      const requestId = createId('external')
      running.current = requestId
      const result = await api.chat({ accountId, requestId, conversationId: `${accountId}:test`, text: TEST_PROMPT })
        .finally(() => { if (running.current === requestId) running.current = null })
      if (!live.current) return
      const reply = result.text.trim().replace(/\s+/g, ' ')
      setStatus({ note: `${kind === 'cli' ? '试运行成功' : '连接成功'}：${reply ? reply.slice(0, 80) : '（空回复）'}` })
    } catch (error) {
      if (live.current) setStatus({ error: errorText(error) })
    }
  }

  return kind === 'openai'
    ? <ApiForm initial={API_DEFAULTS} status={status} onSubmit={(v) => void submit(v)} onTest={(v) => void test(v)} />
    : <CliForm initial={{ ...CLI_DEFAULTS, args: [...CLI_DEFAULTS.args] }} status={status} onSubmit={(v) => void submit(v)} onTest={(v) => void test(v)} />
}
