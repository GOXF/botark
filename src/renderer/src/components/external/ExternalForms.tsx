import { useState, type ReactNode } from 'react'
import { FolderOpen, KeyRound, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Field, TextInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { getBridge } from '@/lib/bridge'
import { cn } from '@/lib/cn'
import { addArg, removeArg, type ApiFormValues, type CliFormValues } from './externalForm'

/** GOXF 外部成员 forms (v33 mock ②③). State lives here; saving is the caller's. */

export interface FormStatus {
  busy?: boolean
  error?: string
  /** Result line of 测试连接 / 试运行. */
  note?: string
}

function SettingLine({ title, hint, control }: { title: string; hint: string; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className="text-[14px] font-medium text-ink">{title}</p>
        <p className="text-[12px] text-ink-muted">{hint}</p>
      </div>
      {control}
    </div>
  )
}

function StatusLines({ status }: { status: FormStatus }) {
  return (
    <>
      {status.note && !status.error && <p className="text-[12px] text-ink-secondary" role="status">{status.note}</p>}
      {status.error && <p className="text-[12px] text-status-error" role="alert">{status.error}</p>}
    </>
  )
}

export function ArgChip({ children, prompt, onRemove }: { children: string; prompt?: boolean; onRemove?: () => void }) {
  return (
    <span className={cn(
      'inline-flex h-7 max-w-full items-center gap-1 rounded-full px-2.5 font-mono text-[12px]',
      prompt ? 'bg-accent-50 text-accent-700 dark:text-accent-400' : 'bg-sunken text-ink'
    )}>
      <span className="truncate">{children}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`删除参数 ${children}`} className="-mr-1 rounded-full text-ink-muted hover:text-ink">
          <X className="size-3" aria-hidden />
        </button>
      )}
    </span>
  )
}

export function ApiForm({
  initial, editing, status, onSubmit, onTest
}: {
  initial: ApiFormValues
  /** Editing a saved member: an empty key field keeps the saved key. */
  editing?: { hasApiKey: boolean }
  status: FormStatus
  onSubmit: (values: ApiFormValues) => void
  onTest?: (values: ApiFormValues) => void
}) {
  const [values, setValues] = useState(initial)
  const set = <K extends keyof ApiFormValues>(key: K, value: ApiFormValues[K]) => setValues((v) => ({ ...v, [key]: value }))
  return (
    <form
      className="flex animate-step-in flex-col gap-3 pt-1"
      onSubmit={(event) => { event.preventDefault(); if (!status.busy) onSubmit(values) }}
    >
      <Field label="名字" htmlFor="ext-api-name">
        <TextInput id="ext-api-name" value={values.name} maxLength={60} placeholder="例如 DeepSeek" onChange={(e) => set('name', e.target.value)} />
      </Field>
      <Field label="API 地址" htmlFor="ext-api-url" hint="会请求 …/chat/completions；远程需 HTTPS">
        <TextInput id="ext-api-url" value={values.baseUrl} spellCheck={false} placeholder="https://api.deepseek.com/v1" onChange={(e) => set('baseUrl', e.target.value)} />
      </Field>
      <Field label="模型" htmlFor="ext-api-model">
        <TextInput id="ext-api-model" value={values.model} spellCheck={false} placeholder="deepseek-chat" onChange={(e) => set('model', e.target.value)} />
      </Field>
      <Field
        label="API Key"
        htmlFor="ext-api-key"
        hint={<span className="inline-flex items-center gap-1"><KeyRound className="size-3" aria-hidden /> 只保存在本机系统钥匙串，界面和日志都不显示</span>}
      >
        <TextInput
          id="ext-api-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={values.apiKey}
          placeholder={editing?.hasApiKey ? '已保存（留空不改）' : '本机服务无鉴权可留空'}
          onChange={(e) => set('apiKey', e.target.value)}
        />
      </Field>
      <div className="divide-y divide-line">
        <SettingLine
          title="流式回复"
          hint="边生成边显示（SSE）"
          control={<SwitchPill size="sm" checked={values.stream} onCheckedChange={(on) => set('stream', on)} aria-label="流式回复" />}
        />
        <SettingLine
          title="超时（秒）"
          hint="一轮最长等多久"
          control={<TextInput className="w-24 text-right" inputMode="numeric" value={values.timeoutSec} onChange={(e) => set('timeoutSec', e.target.value)} aria-label="超时（秒）" />}
        />
      </div>
      <Field label="系统提示（可选）" htmlFor="ext-api-sys">
        <TextInput id="ext-api-sys" value={values.systemPrompt} placeholder="例如：你是群里的代码审查员" onChange={(e) => set('systemPrompt', e.target.value)} />
      </Field>
      <StatusLines status={status} />
      <footer className="flex items-center justify-end gap-2 pt-1">
        {onTest && <Button type="button" variant="secondary" disabled={status.busy} onClick={() => onTest(values)}>测试连接</Button>}
        <Button type="submit" variant="primary" disabled={status.busy}>{editing ? '保存' : '添加'}</Button>
      </footer>
    </form>
  )
}

function ArgsEditor({ args, onChange }: { args: string[]; onChange: (args: string[]) => void }) {
  const [typed, setTyped] = useState('')
  const commit = () => {
    if (!typed) return
    onChange(addArg(args, typed))
    setTyped('')
  }
  return (
    <div id="ext-cli-args" className="flex flex-wrap items-center gap-1.5 rounded-lg border border-line-strong p-1.5">
      {args.map((arg, i) => (
        <ArgChip key={`${i}:${arg}`} prompt={arg.includes('{prompt}')} onRemove={() => onChange(removeArg(args, i))}>{arg}</ArgChip>
      ))}
      <input
        value={typed}
        aria-label="添加参数"
        placeholder="+ 添加参数（回车）"
        spellCheck={false}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit() }
          if (e.key === 'Backspace' && !typed && args.length) onChange(args.slice(0, -1))
        }}
        className="h-7 min-w-28 flex-1 bg-transparent px-1.5 font-mono text-[12px] text-ink outline-none placeholder:text-ink-muted"
      />
    </div>
  )
}

export function CliForm({
  initial, editing, status, onSubmit, onTest
}: {
  initial: CliFormValues
  editing?: boolean
  status: FormStatus
  onSubmit: (values: CliFormValues) => void
  onTest?: (values: CliFormValues) => void
}) {
  const [values, setValues] = useState(initial)
  const set = <K extends keyof CliFormValues>(key: K, value: CliFormValues[K]) => setValues((v) => ({ ...v, [key]: value }))
  const pick = getBridge()?.external?.pickDirectory
  const windows = getBridge()?.platform === 'win32'
  return (
    <form
      className="flex animate-step-in flex-col gap-3 pt-1"
      onSubmit={(event) => { event.preventDefault(); if (!status.busy) onSubmit(values) }}
    >
      <Field label="名字" htmlFor="ext-cli-name">
        <TextInput id="ext-cli-name" value={values.name} maxLength={60} placeholder="例如 Claude CLI" onChange={(e) => set('name', e.target.value)} />
      </Field>
      <Field
        label="命令"
        htmlFor="ext-cli-cmd"
        hint={windows ? '只填程序名或完整路径；请填 .exe（如 node.exe），不支持 .cmd/.bat，脚本路径放进参数' : '只填程序名或完整路径，如 claude'}
      >
        <TextInput id="ext-cli-cmd" className="font-mono" spellCheck={false} value={values.command} placeholder={windows ? 'node.exe' : 'claude'} onChange={(e) => set('command', e.target.value)} />
      </Field>
      <Field label="参数" htmlFor="ext-cli-args" hint="每格一个参数，不经过命令行解释器；{prompt} 会原样替换成本轮消息">
        <ArgsEditor args={values.args} onChange={(args) => set('args', args)} />
      </Field>
      <SettingLine
        title="消息怎么传"
        hint="参数里的 {prompt}，或写进标准输入"
        control={
          <SegmentedControl size="sm" value={values.input} onValueChange={(v) => set('input', v)}
            options={[{ value: 'arg', label: '参数' }, { value: 'stdin', label: 'stdin' }]} aria-label="消息怎么传" />
        }
      />
      <Field label="工作目录" htmlFor="ext-cli-cwd" hint="留空 = 所在群的工作区目录">
        <div className="flex gap-2">
          <TextInput id="ext-cli-cwd" className="font-mono" spellCheck={false} value={values.cwd} placeholder="群工作区（默认）" onChange={(e) => set('cwd', e.target.value)} />
          {pick && (
            <Button type="button" variant="secondary" onClick={() => void pick().then((dir) => { if (dir) set('cwd', dir) }).catch(() => undefined)}>
              <FolderOpen aria-hidden /> 选择
            </Button>
          )}
        </div>
      </Field>
      <SettingLine
        title="超时（秒）"
        hint="超时会结束进程"
        control={<TextInput className="w-24 text-right" inputMode="numeric" value={values.timeoutSec} onChange={(e) => set('timeoutSec', e.target.value)} aria-label="超时（秒）" />}
      />
      <StatusLines status={status} />
      <footer className="flex items-center justify-end gap-2 pt-1">
        {onTest && <Button type="button" variant="secondary" disabled={status.busy} onClick={() => onTest(values)}>试运行</Button>}
        <Button type="submit" variant="primary" disabled={status.busy}>{editing ? '保存' : '添加'}</Button>
      </footer>
    </form>
  )
}
