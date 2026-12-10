import type { ReactNode } from 'react'
import {
  ChevronRight,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  KeyRound,
  Lock,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Unlink,
  Wrench,
  X
} from 'lucide-react'
import { Section } from '@/components/info/Section'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { Field, TextInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { StatusBadge } from '@/components/ui/Status'
import { cn } from '@/lib/cn'

/**
 * v48：资料来源（方案 docs/plans/rooms/feat-workspace-sources.md，PR #78）。
 * 第 1 行 = 设置 → 通用「默认项目目录」；绑定弹窗（本机目录 / SSH 服务器）。
 * 第 2 行 = 第一次连接确认主机指纹；指纹变了直接拒连；成员看到的（只有「SSH：主机名:/根目录」）。
 * 第 3 行 = 群右栏：「资料」放进「工作区」页（不加第 6 页）；单聊信息栏：未绑定 → 绑定；已绑定本机目录。
 */
const noop = () => {}

function Column({ title, width, children, bare }: { title: string; width: number; children: ReactNode; bare?: boolean }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      {bare ? children : <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">{children}</div>}
    </div>
  )
}

/** Static copy of components/ui/Dialog's shell (the real one portals to body). */
function DialogShell({ title, icon, children, footer }: { title: string; icon?: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-canvas shadow-dialog">
      <header className="flex h-14 shrink-0 items-center gap-2 px-4">
        {icon}
        <h2 className="min-w-0 flex-1 truncate px-1 text-[15px] leading-5 font-semibold tracking-tight text-ink">{title}</h2>
        <X className="size-4 text-ink-muted" aria-hidden />
      </header>
      <div className="flex flex-col gap-4 px-5 pb-5">{children}</div>
      <footer className="flex items-center justify-end gap-2 px-5 pb-5">{footer}</footer>
    </div>
  )
}

function Face({ emoji }: { emoji: string }) {
  return <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-[14px]">{emoji}</span>
}

/* ───────────── 1. 设置 → 通用 ───────────── */

function SettingsGeneral() {
  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-6">
      <div>
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">通用与安全</h2>
        <p className="mt-1 text-[13px] text-ink-secondary">调整外观、管理侧栏分组、清除本机凭据。</p>
      </div>
      <div className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-soft">
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-ink">外观</p>
            <p className="text-[12px] text-ink-muted">沙色浅色与沙色深色主题</p>
          </div>
          <SegmentedControl size="sm" value="system" onValueChange={noop} options={[{ value: 'system', label: '跟随系统' }, { value: 'light', label: '浅色' }, { value: 'dark', label: '深色' }]} />
        </div>
        <div className="flex flex-col gap-2.5 px-4 py-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[14px] font-medium text-ink">
                默认项目目录
                <span className="inline-flex h-5 items-center rounded-full bg-accent-50 px-2 text-[11px] font-medium text-accent-700 dark:text-accent-400">新</span>
              </p>
              <p className="text-[12px] text-ink-muted">新建群自动绑定这个目录；可空，群里可改、可解绑</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button size="sm"><FolderOpen />更换</Button>
              <Button size="sm" variant="ghost">清除</Button>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-sunken px-2.5 py-1.5 dark:bg-main">
            <HardDrive className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span className="truncate font-mono text-[12px] text-ink">D:\Projects\botark</span>
          </div>
          <p className="text-[12px] text-ink-muted">从单聊拉群、交给其他群组时，沿用来源的目录。旧群不动。</p>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-ink">启动时打开</p>
            <p className="text-[12px] text-ink-muted">打开 BotArk 时先看哪一页</p>
          </div>
          <SegmentedControl size="sm" value="last" onValueChange={noop} options={[{ value: 'last', label: '上次' }, { value: 'board', label: '看板' }]} />
        </div>
      </div>
    </div>
  )
}

/* ───────────── 2. 绑定弹窗 ───────────── */

function BindDialog() {
  return (
    <DialogShell
      title="绑定资料来源 · 开发组"
      footer={
        <>
          <Button size="md">取消</Button>
          <Button size="md" variant="primary">连接并绑定</Button>
        </>
      }
    >
      <SegmentedControl
        size="md"
        fullWidth
        value="ssh"
        onValueChange={noop}
        aria-label="资料来源"
        options={[
          { value: 'local', label: '本机目录', icon: <HardDrive className="size-3.5" /> },
          { value: 'ssh', label: 'SSH 服务器', icon: <Server className="size-3.5" /> }
        ]}
      />
      <div className="flex gap-3">
        <Field label="主机" className="min-w-0 flex-1">
          <TextInput value="10.0.8.21" onChange={noop} aria-label="主机" />
        </Field>
        <Field label="端口" className="w-24">
          <TextInput value="22" onChange={noop} aria-label="端口" />
        </Field>
      </div>
      <Field label="用户名">
        <TextInput value="botark-ro" onChange={noop} aria-label="用户名" />
      </Field>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-ui font-medium text-ink">认证方式</span>
          <SegmentedControl
            size="sm"
            value="key"
            onValueChange={noop}
            aria-label="认证方式"
            options={[
              { value: 'key', label: '私钥（推荐）' },
              { value: 'password', label: '密码' }
            ]}
          />
        </div>
        <div className="flex items-center gap-2">
          <TextInput value="~/.ssh/id_ed25519" onChange={noop} readOnly aria-label="私钥文件" className="font-mono text-[13px]" />
          <Button size="md" className="shrink-0"><KeyRound />选择</Button>
        </div>
        <TextInput value="" onChange={noop} type="password" placeholder="私钥口令（没有就留空）" aria-label="私钥口令" />
      </div>
      <Field label="根目录（必填）" hint="成员只能看到这个目录里面，越界的路径和软链接一律拒绝">
        <TextInput value="/srv/app" onChange={noop} aria-label="根目录" className="font-mono text-[13px]" />
      </Field>
      <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-ink">只读</p>
          <p className="text-[12px] text-ink-muted">关掉后成员才能写和改，每次写入仍要你批准</p>
        </div>
        <SwitchPill checked onCheckedChange={noop} aria-label="只读" />
      </div>
      <p className="flex items-start gap-1.5 text-[12px] text-ink-muted">
        <Lock className="mt-0.5 size-3 shrink-0" aria-hidden />
        密码和私钥加密存在本机，不进提示词、不发给任何成员；成员只看到「SSH：10.0.8.21:/srv/app」。
      </p>
    </DialogShell>
  )
}

/* ───────────── 3. 主机指纹 ───────────── */

function KV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-14 shrink-0 text-[12px] text-ink-muted">{k}</span>
      <span className={cn('min-w-0 flex-1 break-all text-[13px] text-ink', mono && 'font-mono text-[12px]')}>{v}</span>
    </div>
  )
}

function FingerprintConfirm() {
  return (
    <DialogShell
      title="第一次连接这台服务器"
      icon={<ShieldCheck className="size-4 text-accent-600 dark:text-accent-400" aria-hidden />}
      footer={
        <>
          <Button size="md">取消</Button>
          <Button size="md" variant="primary">信任并连接</Button>
        </>
      }
    >
      <p className="text-[13px] text-ink-secondary">核对指纹和服务器上看到的一致再继续。信任后记住它，以后指纹变了会拒绝连接。</p>
      <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface px-3 py-2.5">
        <KV k="主机" v="10.0.8.21:22" mono />
        <KV k="类型" v="ED25519" />
        <KV k="指纹" v="SHA256:pX3c9Qm4tV0hR2yLwK8eNfB1aZsD7uJ6oGiT5vYcE0M" mono />
      </div>
      <p className="text-[12px] text-ink-muted">在服务器上查看：<span className="break-all font-mono">ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub</span></p>
    </DialogShell>
  )
}

function FingerprintChanged() {
  return (
    <div className="flex flex-col gap-4">
      <DialogShell
        title="服务器指纹变了，已拒绝连接"
        icon={<ShieldAlert className="size-4 text-status-error-ink" aria-hidden />}
        footer={
          <>
            <Button size="md" variant="danger">换过密钥，重新信任</Button>
            <Button size="md" variant="primary">知道了</Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-secondary">可能是服务器重装或换了密钥，也可能有人在中间冒充。确认之前，成员读不到这台服务器。</p>
        <div className="flex flex-col gap-1.5 rounded-xl border border-status-error/30 bg-status-error/10 px-3 py-2.5">
          <KV k="主机" v="10.0.8.21:22" mono />
          <KV k="记住的" v="SHA256:pX3c9Qm4tV0hR2yLwK8eNfB1aZsD7uJ6oGiT5vYcE0M" mono />
          <KV k="这次的" v="SHA256:Hq81LzWmA0cR7sYkP3dXvT9nBfE2uJ5oGiK4wNcZx6Q" mono />
        </div>
      </DialogShell>
    </div>
  )
}

/* ───────────── 成员看到的 ───────────── */

function MemberView() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-center gap-1.5 text-center text-[12px] text-ink-muted">
        <Server className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>资料来源：SSH：10.0.8.21:/srv/app · 只读</span>
      </div>
      <div className="flex justify-end">
        <div className="rounded-2xl bg-ink px-3.5 py-2 text-[13px] text-main">@Hark 服务器上哪里配置了超时？</div>
      </div>
      <div className="flex items-start gap-2.5">
        <Face emoji="🌙" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">Hark</span>
          <div className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-3 py-2 shadow-soft">
            <div className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
              <Wrench className="size-3 shrink-0" aria-hidden />
              <span className="font-mono">grep("config", "timeout")</span>
              <span className="ml-auto shrink-0 text-[11px] text-ink-muted">3 处</span>
            </div>
            <p className="truncate font-mono text-[12px] text-ink">config/app.yaml:14  timeout: 20s</p>
            <p className="truncate font-mono text-[12px] text-ink">config/worker.yaml:8  timeout: 60s</p>
          </div>
          <div className="w-fit rounded-2xl bg-sunken px-3.5 py-2 text-[13px] text-ink">在 config/app.yaml 第 14 行，现在是 20 秒。</div>
        </div>
      </div>
      <div className="rounded-lg bg-sunken px-3 py-2">
        <p className="mb-1 text-[12px] font-medium text-ink-secondary">提示词里成员拿到的（看不见，只给 Bot）</p>
        <p className="font-mono text-[12px] text-ink">[TOOL] 工作区 SSH：10.0.8.21:/srv/app（只读）</p>
        <p className="font-mono text-[12px] text-ink">工具：list · read · search · grep</p>
      </div>
      <p className="text-[12px] text-ink-muted">只读时没有 write / patch；可写时每次写入照旧弹窗批准。用户名、密码、私钥都不出现。</p>
    </div>
  )
}

/* ───────────── 资料浏览（右栏 / 信息栏共用） ───────────── */

type Entry = { name: string; dir?: boolean; meta: string; kind?: 'md' | 'code' | 'text' }

function EntryRow({ e, active }: { e: Entry; active?: boolean }) {
  const Icon = e.dir ? Folder : e.kind === 'md' ? FileText : e.kind === 'code' ? FileCode : FileText
  return (
    <button type="button" className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-hover', active && 'bg-hover')}>
      <Icon className={cn('size-4 shrink-0', e.dir ? 'text-accent-600 dark:text-accent-400' : 'text-ink-muted')} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{e.name}</span>
      <span className="shrink-0 text-[11px] text-ink-muted">{e.meta}</span>
      {e.dir && <ChevronRight className="size-3.5 shrink-0 text-ink-muted" aria-hidden />}
    </button>
  )
}

function Browser({ crumbs, entries, active }: { crumbs: string[]; entries: Entry[]; active?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" aria-hidden />
        <TextInput value="" onChange={noop} placeholder="搜文件名或内容" aria-label="搜索资料" className="h-8 pl-8 text-[13px] dark:bg-main" />
      </div>
      <div className="flex min-w-0 items-center gap-1 text-[12px] text-ink-muted">
        {crumbs.map((c, i) => (
          <span key={c} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight className="size-3 shrink-0" aria-hidden />}
            <span className={cn('truncate font-mono', i === crumbs.length - 1 && 'text-ink-secondary')}>{c}</span>
          </span>
        ))}
      </div>
      <div className="-mx-1 flex flex-col">
        {entries.map((e) => <EntryRow key={e.name} e={e} active={e.name === active} />)}
      </div>
      <p className="text-[11px] text-ink-muted">点开文件用聊天里的文件卡预览：Markdown / 文本在侧栏，CSV 成表格，其他下载。</p>
    </div>
  )
}

function SourceCard({ kind, label, readOnly, status }: { kind: 'ssh' | 'local'; label: string; readOnly?: boolean; status: 'online' | 'error' }) {
  const Icon = kind === 'ssh' ? Server : HardDrive
  return (
    <div className={cn('flex flex-col gap-2 rounded-xl border p-2.5', status === 'error' ? 'border-status-error/30 bg-status-error/10' : 'border-line bg-sunken/45')}>
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-medium text-ink" title={label}>{label}</span>
      </div>
      <div className="flex items-center gap-1.5">
        {status === 'online' ? <StatusBadge status="online" label="已连接" /> : <StatusBadge status="error" label="指纹不符 · 已拒连" className="whitespace-nowrap" />}
        {readOnly && status === 'online' && <span className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-hover px-2 text-[11px] font-medium text-ink-secondary"><Lock className="size-3" aria-hidden />只读</span>}
        <span className="min-w-0 flex-1" />
        <Button size="sm" className="shrink-0">更换</Button>
        <button type="button" title="解除绑定" aria-label="解除绑定" className="press-icon grid size-7 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-hover hover:text-status-error-ink">
          <Unlink className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

const SSH_ENTRIES: Entry[] = [
  { name: 'config', dir: true, meta: '4 项' },
  { name: 'scripts', dir: true, meta: '7 项' },
  { name: 'README.md', meta: '3 KB', kind: 'md' },
  { name: 'docker-compose.yml', meta: '2 KB', kind: 'code' },
  { name: 'deploy.log', meta: '412 KB', kind: 'text' }
]

function GroupPanel() {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-main pb-3">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] leading-5 font-semibold tracking-tight text-ink">开发组</p>
          <p className="mt-0.5 text-[12px] text-ink-muted">3 位成员</p>
        </div>
      </div>
      <div className="px-4 pb-1">
        <SegmentedControl
          value="workspace"
          onValueChange={noop}
          fullWidth
          size="xs"
          aria-label="协作设置"
          options={[
            { value: 'overview', label: '编排' },
            { value: 'workspace', label: '工作区' },
            { value: 'slack', label: 'Slack' },
            { value: 'handoff', label: '交接' },
            { value: 'files', label: '文件' }
          ]}
        />
      </div>
      <Section title="资料来源">
        <SourceCard kind="ssh" label="SSH：10.0.8.21:/srv/app" readOnly status="online" />
      </Section>
      <Section title="资料" count={5}>
        <Browser crumbs={['/srv/app']} entries={SSH_ENTRIES} active="README.md" />
      </Section>
      <Section title="插入引用 · MCP" defaultOpen={false}>
        <p className="text-[12px] text-ink-muted">原来的 文件 / 目录 / MCP 工具，收起放在下面</p>
      </Section>
    </div>
  )
}

function ChatHeader() {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-4 pb-2">
      <Face emoji="🌙" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] leading-5 font-semibold tracking-tight text-ink">Hark</p>
        <p className="mt-0.5 text-[12px] text-ink-muted">单聊</p>
      </div>
    </div>
  )
}

function ChatUnbound() {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-main pb-3">
      <ChatHeader />
      <Section title="资料">
        <div className="flex flex-col gap-2.5">
          <p className="text-[12px] text-ink-secondary">绑一个目录或服务器，Hark 就能在这个单聊里读文件、按内容搜。没绑时不加任何提示词。</p>
          <div className="flex gap-2">
            <Button size="sm" variant="primary"><HardDrive />本机目录</Button>
            <Button size="sm"><Server />SSH 服务器</Button>
          </div>
          <button type="button" className="flex w-full items-center gap-2 rounded-md bg-hover px-2 py-1.5 text-left">
            <FolderOpen className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-[12px] text-ink-secondary">用默认项目目录 <span className="font-mono">D:\Projects\botark</span></span>
          </button>
        </div>
      </Section>
      <Section title="笔记" defaultOpen={false}><p className="text-[12px] text-ink-muted">—</p></Section>
    </div>
  )
}

const LOCAL_ENTRIES: Entry[] = [
  { name: 'docs', dir: true, meta: '12 项' },
  { name: 'src', dir: true, meta: '9 项' },
  { name: 'AGENTS.md', meta: '4 KB', kind: 'md' },
  { name: 'package.json', meta: '3 KB', kind: 'code' }
]

function ChatBound() {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-main pb-3">
      <ChatHeader />
      <Section title="资料" count={4}>
        <div className="flex flex-col gap-3">
          <SourceCard kind="local" label="D:\Projects\botark" status="online" />
          <Browser crumbs={['botark']} entries={LOCAL_ENTRIES} />
        </div>
      </Section>
      <Section title="资料 · 指纹不符时" defaultOpen>
        <SourceCard kind="ssh" label="SSH：10.0.8.21:/srv/app" readOnly status="error" />
      </Section>
    </div>
  )
}

export function V48WorkspaceSourcesMock() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start gap-6">
        <Column title="设置 → 通用 · 默认项目目录" width={520} bare><SettingsGeneral /></Column>
        <Column title="绑定弹窗 · 选 SSH 服务器（默认只读、推荐私钥）" width={460} bare><BindDialog /></Column>
      </div>
      <div className="flex items-start gap-6">
        <Column title="第一次连接 · 确认主机指纹" width={360} bare><FingerprintConfirm /></Column>
        <Column title="指纹变了 · 拒绝连接" width={380} bare><FingerprintChanged /></Column>
        <Column title="成员看到的" width={380}><MemberView /></Column>
      </div>
      <div className="flex items-start gap-6">
        <Column title="群右栏 ·「资料」放进「工作区」页" width={340} bare><GroupPanel /></Column>
        <Column title="单聊信息栏 · 未绑定" width={340} bare><ChatUnbound /></Column>
        <Column title="单聊信息栏 · 已绑定本机目录 / 出错" width={340} bare><ChatBound /></Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">
        选「本机目录」时弹窗只有一行目录选择 + 只读开关（本机默认可写，与现在一致）。英文：Sources / Local folder / SSH server / Read-only / Trust and connect。
      </p>
    </div>
  )
}
