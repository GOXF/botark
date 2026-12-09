import type { ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, Download, FileCode, FileText, Globe, Paperclip, ScrollText } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { TypedFileCard } from '@/components/chat/TypedFileCard'
import { fileKind } from '@/components/chat/fileKind'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { TextInput } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { MENU_SURFACE } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'

/**
 * v47：#83 群文件（方案 docs/plans/rooms/feat-rooms-member-files.md）。
 * 左 = 右栏新增「文件」页：用户附件和成员产出的文件按人分组，同名按版本区分，点开复用文件卡片。
 * 中 = 群里：Hark 产出 landing.html → 轮到 Grok 时作附件发过去；平台收不了附件时改发摘要，可按需取全文。
 * 右 = 群间交接：「交给其他群组」多一块「一起带过去」，对方收到的需求下面带着文件。
 */
const noop = () => {}

function Column({ title, width, children }: { title: string; width: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function Face({ emoji }: { emoji: string }) {
  return <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-[14px]">{emoji}</span>
}

type Kind = 'html' | 'md' | 'pdf'
const TILE: Record<Kind, { icon: typeof Globe; cls: string }> = {
  html: { icon: Globe, cls: 'bg-accent-50 text-accent-600' },
  md: { icon: FileCode, cls: 'bg-status-online/10 text-status-online-ink' },
  pdf: { icon: FileText, cls: 'bg-status-error/10 text-status-error-ink' }
}

function FileRow({ kind, name, meta, version, active, old }: { kind: Kind; name: string; meta: string; version?: string; active?: boolean; old?: boolean }) {
  const T = TILE[kind]
  const icon = 'press-icon grid size-6 place-items-center rounded-full text-ink-muted hover:bg-active hover:text-ink'
  return (
    <div className={cn('flex items-center gap-2.5 rounded-xl px-2 py-1.5', active && 'bg-hover', old && 'opacity-60')}>
      <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', T.cls)}><T.icon className="size-4" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-[13px] font-medium text-ink">{name}</p>
          {version && <span className="shrink-0 rounded-full bg-sunken px-1.5 py-px text-[11px] text-ink-secondary">{version}</span>}
        </div>
        <p className="truncate text-[12px] text-ink-muted">{meta}</p>
      </div>
      {active && (
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" title="查看原消息" className={icon}><ArrowUpRight className="size-3.5" /></button>
          <button type="button" title="下载" className={icon}><Download className="size-3.5" /></button>
        </div>
      )}
    </div>
  )
}

function Group({ emoji, name, children }: { emoji: string; name: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5 px-2 pb-0.5 text-[12px] font-medium text-ink-secondary">
        <span className="text-[13px]">{emoji}</span>{name}
      </div>
      {children}
    </div>
  )
}

function FilesTab() {
  return (
    <>
      <SegmentedControl
        value="files"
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
      <Section title="群文件" count={4}>
        <div className="flex flex-col gap-3">
          <Group emoji="🙂" name="你">
            <FileRow kind="md" name="需求.md" meta="Markdown · 2 KB · 13:52" />
          </Group>
          <Group emoji="🌙" name="Hark">
            <FileRow kind="html" name="landing.html" version="第 2 版" meta="网页 · 18 KB · 14:20" active />
            <FileRow kind="html" name="landing.html" version="第 1 版" meta="网页 · 16 KB · 14:05" old />
          </Group>
          <Group emoji="⚡" name="Grok">
            <FileRow kind="pdf" name="评审意见.pdf" meta="PDF · 96 KB · 14:31" />
          </Group>
        </div>
      </Section>
      <p className="px-2 text-[11px] text-ink-faint">点开就是聊天里的文件卡片：网页、PDF 交系统打开，程序只能下载。大文件只记清单和本机缓存，不写进聊天记录。</p>
    </>
  )
}

function SystemLine({ children }: { children: ReactNode }) {
  return <div className="flex items-start justify-center gap-1.5 text-center text-[12px] text-ink-muted">{children}</div>
}

function Chat() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-2.5">
        <Face emoji="🌙" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="text-[13px] font-medium text-ink">Hark</span>
          <div className="w-fit rounded-2xl bg-sunken px-3.5 py-2 text-[13px] text-ink">首页做好了，按需求改了配色和按钮。</div>
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
            <TypedFileCard
              name="landing.html"
              info={fileKind('landing.html', 'text/html')}
              onPreview={noop}
              onFullscreen={noop}
              onSystemOpen={noop}
              onDownload={noop}
              onCancel={noop}
              onReveal={noop}
            />
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <div className="rounded-2xl bg-ink px-3.5 py-2 text-[13px] text-main">@Grok 审一下</div>
      </div>
      <SystemLine><Paperclip className="mt-0.5 size-3.5 shrink-0" aria-hidden />landing.html（来自 @Hark）已作附件发给 @Grok</SystemLine>
      <div className="flex items-start gap-2.5">
        <Face emoji="⚡" />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[13px] font-medium text-ink">Grok</span>
          <div className="rounded-2xl bg-sunken px-3.5 py-2 text-[13px] text-ink">看了 landing.html：首屏按钮太小，底部链接两个打不开。</div>
        </div>
      </div>
      <SystemLine>
        <ScrollText className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>@豆包 收不了附件：改发文件名、大小和前 300 字，需要时它可以自己取全文</span>
      </SystemLine>
    </div>
  )
}

function Handoff() {
  return (
    <div className="flex flex-col gap-4">
      <div className={cn('flex flex-col gap-2 p-3', MENU_SURFACE)}>
        <h3 className="text-[14px] font-semibold text-ink">交给其他群组</h3>
        <div className="flex items-center gap-2.5 rounded-lg bg-accent-50 px-2 py-1.5">
          <Face emoji="🔍" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">评审组</p>
            <p className="text-[12px] text-ink-muted">3 位成员 · 空闲</p>
          </div>
        </div>
        <div className="flex flex-col gap-1 rounded-lg border border-line bg-sunken px-2.5 py-2">
          <p className="text-[12px] font-medium text-ink-secondary">一起带过去 · 2</p>
          {[
            { name: 'landing.html', from: '来自 @Hark · 第 2 版' },
            { name: '需求.md', from: '来自 你' }
          ].map((f) => (
            <label key={f.name} className="flex items-center gap-2 py-0.5">
              <SwitchPill size="sm" checked onCheckedChange={noop} aria-label={`带上 ${f.name}`} />
              <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{f.name}</span>
              <span className="shrink-0 text-[11px] text-ink-muted">{f.from}</span>
            </label>
          ))}
          <p className="text-[11px] text-ink-faint">默认勾上 [FINAL] 里提到的文件</p>
        </div>
        <TextInput value="" onChange={noop} placeholder="附言（可选）：重点看哪里" aria-label="附言" className="h-8 text-[13px]" />
        <div className="flex justify-end gap-2">
          <Button size="sm">取消</Button>
          <Button size="sm" variant="primary">交给评审组</Button>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 text-[13px]">
          <span className="font-semibold tracking-tight text-ink">开发组</span>
          <span className="rounded-full bg-accent-50 px-1.5 py-px text-[11px] font-medium text-accent-600">需求</span>
          <span className="text-[12px] text-ink-muted">14:40</span>
        </div>
        <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-soft">
          <p className="mb-2 text-[14px] leading-5.5 font-medium text-ink">首页定稿，请评审</p>
          <div className="mb-2 rounded-lg border-l-[3px] border-status-online bg-sunken px-3 py-2">
            <div className="mb-1 flex items-center justify-between gap-2 text-[12px] text-ink-muted">
              <span className="truncate">[FINAL] @Hark</span>
              <Button size="sm" variant="ghost" className="h-6 gap-0.5 px-2 text-accent-600 [&_svg]:size-3">查看原消息 <ArrowRight /></Button>
            </div>
            <p className="text-[13px] leading-5 text-ink">配色和按钮已按需求改完，见附件。</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['landing.html', '需求.md'].map((n) => (
              <span key={n} className="inline-flex h-6 items-center gap-1 rounded-full bg-hover px-2 text-[12px] text-ink-secondary">
                <Paperclip className="size-3" aria-hidden />{n}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function V47RoomMemberFilesMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="右栏 · 新增「文件」页" width={340}><FilesTab /></Column>
        <Column title="群里 · 文件传给下一位" width={420}><Chat /></Column>
        <Column title="群间交接 · 带上文件" width={360}><Handoff /></Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">
        其他成员的提示词里会多一个「[文件：landing.html（来自 @Hark）]」标签（看不见，只给 Bot）。英文：Files / Bring along / sent to @Grok as attachment。
      </p>
    </div>
  )
}
