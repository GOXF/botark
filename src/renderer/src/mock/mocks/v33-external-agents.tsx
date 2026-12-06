import type { ReactNode } from 'react'
import { ChevronRight, FolderOpen, KeyRound, ListPlus, ShieldCheck, SquareTerminal, Globe, X } from 'lucide-react'
import type { PlatformDescriptor } from '@adapters/types'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Field, TextInput } from '@/components/ui/Field'
import { PlatformGlyph } from '@/components/ui/PlatformGlyph'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { cn } from '@/lib/cn'

/**
 * v33：外部成员（PR #56）。添加 Bot 对话框新增「外部 API」「本地命令」两种，
 * 各自一张配置表单；本地命令第一次在群里被叫到时，先出一张确认卡，允许后才运行。
 * 逻辑已在主进程（confirmedAt + 指纹），这里只是界面方案。
 */
const glyph = (id: string, name: string, monogram: string): PlatformDescriptor =>
  ({ id: id as PlatformDescriptor['id'], name, description: '', availability: 'available', monogram })
const PLATFORMS = [glyph('meta-muse', 'Meta Muse', 'M'), glyph('hark', 'Hark', 'H'), glyph('gemini', 'Google Gemini', 'Ge'), glyph('hermes', 'Hermes', 'He')]

function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col rounded-2xl border-[0.5px] border-line-strong bg-main shadow-dialog">{children}</div>
    </div>
  )
}

function DialogHead({ title, back }: { title: string; back?: boolean }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-4">
      {back && <ChevronRight className="size-4 rotate-180 text-ink-muted" aria-hidden />}
      <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{title}</h2>
      <X className="size-4 text-ink-muted" aria-hidden />
    </header>
  )
}

function PlatformRow({ icon, name, hint, highlighted }: { icon: ReactNode; name: string; hint?: string; highlighted?: boolean }) {
  return (
    <li>
      <button
        type="button"
        className={cn(
          'group press flex h-12 w-full items-center gap-3 rounded-xl px-2.5 text-left',
          highlighted ? 'bg-accent-50/70 ring-1 ring-accent-300/70' : 'hover:bg-hover'
        )}
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium text-ink">{name}</span>
          {hint && <span className="block truncate text-[12px] text-ink-muted">{hint}</span>}
        </span>
        <ChevronRight className={cn('size-4', highlighted ? 'text-accent-600' : 'text-ink-faint')} aria-hidden />
      </button>
    </li>
  )
}

function ExtGlyph({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-700 ring-1 ring-line dark:text-accent-400 [&_svg]:size-[18px]">
      {children}
    </span>
  )
}

function PickStep() {
  return (
    <Panel title="① 选平台：列表末尾多一组「外部成员」" className="w-[360px]">
      <DialogHead title="添加 Bot" />
      <div className="px-4 pb-4">
        <ul className="flex flex-col gap-0.5">
          {PLATFORMS.map((p) => (
            <PlatformRow key={p.id} icon={<PlatformGlyph platform={p} size="md" />} name={p.name} />
          ))}
        </ul>
        <p className="mt-3 mb-1 px-2.5 text-[11px] font-medium text-ink-muted">外部成员</p>
        <ul className="flex flex-col gap-0.5">
          <PlatformRow icon={<ExtGlyph><Globe /></ExtGlyph>} name="外部 API" hint="OpenAI 兼容接口 · 填地址、模型和 Key" highlighted />
          <PlatformRow icon={<ExtGlyph><SquareTerminal /></ExtGlyph>} name="本地命令" hint="本机命令行工具 · 如 claude -p" />
        </ul>
        <div className="mt-3 grid grid-cols-2 gap-2 opacity-60">
          <span className="flex h-10 items-center gap-2 rounded-xl border border-line px-3 text-[13px] text-ink">多 Agent 协作室</span>
          <span className="flex h-10 items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 text-[13px] text-ink-secondary">
            <ListPlus className="size-4" aria-hidden /> 批量导入
          </span>
        </div>
      </div>
    </Panel>
  )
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

function ApiStep() {
  return (
    <Panel title="② 外部 API：Key 只存本机钥匙串，再次打开只显示「已保存」" className="w-[400px]">
      <DialogHead title="外部 API" back />
      <div className="flex flex-col gap-3 px-4 pb-2">
        <Field label="名字" htmlFor="m-api-name"><TextInput id="m-api-name" defaultValue="DeepSeek" /></Field>
        <Field label="API 地址" htmlFor="m-api-url" hint="会请求 …/chat/completions；远程需 HTTPS">
          <TextInput id="m-api-url" defaultValue="https://api.deepseek.com/v1" />
        </Field>
        <Field label="模型" htmlFor="m-api-model"><TextInput id="m-api-model" defaultValue="deepseek-chat" /></Field>
        <Field
          label="API Key"
          htmlFor="m-api-key"
          hint={<span className="inline-flex items-center gap-1"><KeyRound className="size-3" aria-hidden /> 只保存在本机系统钥匙串，界面和日志都不显示</span>}
        >
          <TextInput id="m-api-key" type="password" defaultValue="sk-xxxxxxxxxxxxxxxxxxxx" />
        </Field>
        <div className="divide-y divide-line">
          <SettingLine title="流式回复" hint="边生成边显示（SSE）" control={<SwitchPill size="sm" checked onCheckedChange={() => undefined} aria-label="流式回复" />} />
          <SettingLine title="超时" hint="一轮最长等多久" control={<TextInput className="w-24 text-right" defaultValue="120 秒" aria-label="超时" />} />
        </div>
        <Field label="系统提示（可选）" htmlFor="m-api-sys"><TextInput id="m-api-sys" placeholder="例如：你是群里的代码审查员" /></Field>
      </div>
      <footer className="flex items-center justify-end gap-2 px-4 pt-2 pb-4">
        <Button variant="secondary">测试连接</Button>
        <Button variant="primary">添加</Button>
      </footer>
    </Panel>
  )
}

function ArgChip({ children, prompt }: { children: string; prompt?: boolean }) {
  return (
    <span className={cn(
      'inline-flex h-7 items-center rounded-full px-2.5 font-mono text-[12px]',
      prompt ? 'bg-accent-50 text-accent-700 dark:text-accent-400' : 'bg-sunken text-ink'
    )}>
      {children}
    </span>
  )
}

function CliStep() {
  return (
    <Panel title="③ 本地命令：参数逐个填，不经过命令行解释器" className="w-[400px]">
      <DialogHead title="本地命令" back />
      <div className="flex flex-col gap-3 px-4 pb-2">
        <Field label="名字" htmlFor="m-cli-name"><TextInput id="m-cli-name" defaultValue="Claude CLI" /></Field>
        <Field label="命令" htmlFor="m-cli-cmd" hint="只填程序名或完整路径；Windows 上请填 .exe，不支持 .cmd/.bat">
          <TextInput id="m-cli-cmd" className="font-mono" defaultValue="claude" />
        </Field>
        <Field label="参数" htmlFor="m-cli-args" hint="每格一个参数；{prompt} 会原样替换成本轮消息">
          <div id="m-cli-args" className="flex flex-wrap gap-1.5 rounded-lg border border-line-strong p-1.5">
            <ArgChip>-p</ArgChip>
            <ArgChip prompt>{'{prompt}'}</ArgChip>
            <ArgChip>--output-format</ArgChip>
            <ArgChip>text</ArgChip>
            <span className="inline-flex h-7 items-center px-1.5 text-[12px] text-ink-muted">+ 添加参数</span>
          </div>
        </Field>
        <SettingLine
          title="消息怎么传"
          hint="参数里的 {prompt}，或写进标准输入"
          control={
            <SegmentedControl size="sm" value="arg" onValueChange={() => undefined}
              options={[{ value: 'arg', label: '参数' }, { value: 'stdin', label: 'stdin' }]} aria-label="消息怎么传" />
          }
        />
        <Field label="工作目录" htmlFor="m-cli-cwd" hint="留空 = 所在群的工作区目录">
          <div className="flex gap-2">
            <TextInput id="m-cli-cwd" placeholder="群工作区（默认）" />
            <Button variant="secondary"><FolderOpen aria-hidden /> 选择</Button>
          </div>
        </Field>
        <SettingLine title="超时" hint="超时会结束进程" control={<TextInput className="w-24 text-right" defaultValue="300 秒" aria-label="超时" />} />
      </div>
      <footer className="flex items-center justify-end gap-2 px-4 pt-2 pb-4">
        <Button variant="secondary">试运行</Button>
        <Button variant="primary">添加</Button>
      </footer>
    </Panel>
  )
}

export function V33ExternalFormsMock() {
  return (
    <div className="flex w-[1220px] items-start gap-5">
      <PickStep />
      <ApiStep />
      <CliStep />
    </div>
  )
}

/** First time a local command is called in a room: a card in the transcript, nothing runs until 允许. */
function ConfirmCard({ state }: { state: 'ask' | 'changed' }) {
  return (
    <div className="flex w-full items-start gap-3">
      <BotAvatar seed="b-cli" emoji="🖥️" platformId="external" size="sm" status="attention" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-[13px] font-medium text-ink">Claude CLI</span>
          <span className="text-[11px] text-ink-muted">本地命令 · 14:52</span>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-soft">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-status-attention" aria-hidden />
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-ink">
                {state === 'ask' ? '第一次在本机运行这个命令，允许吗？' : '命令改过了，需要重新允许'}
              </p>
              <p className="text-[12px] text-ink-muted">允许后，这个成员在群里被叫到时会直接运行；命令、参数或目录一改就会再问。</p>
            </div>
          </div>
          <div className="flex flex-col gap-1.5 rounded-lg bg-sunken p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <ArgChip>claude</ArgChip>
              <ArgChip>-p</ArgChip>
              <ArgChip prompt>{'{本轮消息}'}</ArgChip>
              <ArgChip>--output-format</ArgChip>
              <ArgChip>{state === 'ask' ? 'text' : 'json'}</ArgChip>
            </div>
            <p className="text-[12px] text-ink-secondary">目录：群工作区 <span className="font-mono">D:\work\botark</span> · 超时 300 秒 · 不经过命令行解释器</p>
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm">拒绝</Button>
            <Button variant="secondary" size="sm">编辑命令</Button>
            <Button variant="primary" size="sm">允许运行</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function V33ExternalConfirmMock() {
  return (
    <div className="flex w-[1220px] items-start gap-5">
      <Panel title="④ 首次运行确认卡（群聊里，叫到这个成员时出现）" className="w-[600px]">
        <div className="flex flex-col gap-5 p-5">
          <div className="flex w-full justify-end">
            <div className="max-w-[76%] rounded-[20px] bg-bubble-user px-4 py-2.5 text-[14px] leading-[22px] text-main">@Claude CLI 看下 src/main 里有没有没关的定时器</div>
          </div>
          <ConfirmCard state="ask" />
        </div>
      </Panel>
      <Panel title="⑤ 改了命令后再叫到：同一张卡，标题换成「需要重新允许」" className="w-[600px]">
        <div className="flex flex-col gap-5 p-5">
          <ConfirmCard state="changed" />
          <p className="px-1 text-[12px] text-ink-muted">成员头像上的状态点为「需要处理」（橙色），直到允许或拒绝。拒绝 = 这一轮跳过，不运行。</p>
        </div>
      </Panel>
    </div>
  )
}
