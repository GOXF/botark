import type { ReactNode } from 'react'
import {
  Check, Download, ExternalLink, FileArchive, FileCode, FileText, Globe, Maximize2, Minimize2, Wrench, X
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { cn } from '@/lib/cn'

/**
 * v38：聊天里的文件卡和回复样式。
 * 现在：所有非图片/音视频文件同一张「预览 + 下载」卡；回复是灰气泡，工具调用是一张白卡。
 * 改后：卡片按类型给图标、类型名、大小和对应动作（HTML/PDF 可全屏、系统浏览器打开；
 * zip/docx 等不给预览，改为用系统程序打开）；回复两种写法 A 无气泡平铺 / B 浅描边气泡。
 */

const TEXT = '给你做好了，是 11:40 那轮的完整表，超过 5% 的丢包和尖峰标红。明天 11:40 的 24 小时报告也会附上同样的 HTML。'

type Kind = 'html' | 'pdf' | 'md' | 'zip'
interface F { kind: Kind; name: string; size: string }
const FILES: F[] = [
  { kind: 'html', name: 'att-monitor.html', size: '48 KB' },
  { kind: 'pdf', name: '线路周报-2026-12-04.pdf', size: '1.2 MB' },
  { kind: 'md', name: 'notes.md', size: '6 KB' },
  { kind: 'zip', name: 'raw-logs.zip', size: '23.4 MB' }
]
const META: Record<Kind, { label: string; Icon: typeof FileText; tile: string }> = {
  html: { label: '网页', Icon: Globe, tile: 'bg-accent-50 text-accent-600' },
  pdf: { label: 'PDF', Icon: FileText, tile: 'bg-status-error/10 text-status-error-ink' },
  md: { label: 'Markdown', Icon: FileCode, tile: 'bg-status-online/10 text-status-online-ink' },
  zip: { label: '压缩包 · 不支持预览', Icon: FileArchive, tile: 'bg-hover text-ink-muted' }
}

/* ---------- 现在 ---------- */
function NowChat() {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <div className="self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">给我html方便我查看</div>
      <div className="flex items-start gap-2 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[12px] leading-4 text-ink-secondary shadow-soft">
        <Wrench className="mt-px size-3.5 text-ink-muted" />
        <span className="font-medium text-ink">发送文件</span><span className="text-ink-muted">完成</span>
      </div>
      <div className="max-w-[78%] rounded-[18px] bg-bubble px-3.5 py-2 text-[14px] leading-6 text-ink">{TEXT}</div>
      <ul className="mt-1 flex w-[78%] flex-col gap-1.5">
        {FILES.map((f) => (
          <li key={f.name} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[12px] shadow-soft">
            <span className="flex min-w-0 items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-50 text-accent-600"><FileText className="size-4" /></span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{f.name}</span>
                <span className="block truncate text-ink-muted">/api/files/cf5a0afc-8bdc…/artifact?key=sessio…</span>
              </span>
            </span>
            <span className="flex shrink-0 gap-1">
              <Button size="sm" variant="secondary" className="text-accent-600"><Maximize2 /> 预览</Button>
              <Button size="sm" variant="primary"><Download /> 下载</Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------- 改后：类型卡 ---------- */
function TypedCard({ f }: { f: F }) {
  const m = META[f.kind]
  const big = f.kind === 'html' || f.kind === 'pdf'
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 shadow-soft">
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', m.tile)}><m.Icon className="size-5" /></span>
      <button type="button" className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[13px] font-medium text-ink">{f.name}</span>
        <span className="block truncate text-[12px] text-ink-muted">{m.label} · {f.size}</span>
      </button>
      <span className="flex shrink-0 items-center gap-0.5">
        {big && <Button size="sm" variant="secondary"><Maximize2 /> 全屏查看</Button>}
        {f.kind === 'html' && <IconButton size="sm" label="在系统浏览器打开"><ExternalLink /></IconButton>}
        {f.kind === 'pdf' && <IconButton size="sm" label="用系统程序打开"><ExternalLink /></IconButton>}
        {f.kind === 'md' && <Button size="sm" variant="secondary"><FileText /> 侧栏阅读</Button>}
        {f.kind === 'zip' && <Button size="sm" variant="secondary"><ExternalLink /> 系统打开</Button>}
        <IconButton size="sm" label="下载"><Download /></IconButton>
      </span>
    </li>
  )
}

function ToolLine() {
  return (
    <div className="flex items-center gap-1.5 text-[12px] text-ink-muted">
      <Check className="size-3.5 text-status-online-ink" />已发送 4 个文件
    </div>
  )
}

function ChatA() {
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">给我html方便我查看</div>
      <ToolLine />
      <p className="max-w-[86%] text-[14px] leading-6 text-ink">{TEXT}</p>
      <ul className="flex w-[86%] flex-col gap-1.5">{FILES.map((f) => <TypedCard key={f.name} f={f} />)}</ul>
    </div>
  )
}

function ChatB() {
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">给我html方便我查看</div>
      <div className="w-[86%] rounded-2xl border border-line bg-surface p-3 shadow-soft">
        <ToolLine />
        <p className="mt-1.5 text-[14px] leading-6 text-ink">{TEXT}</p>
        <ul className="mt-2.5 flex flex-col gap-1.5 border-t border-line pt-2.5">
          {FILES.map((f) => <TypedCard key={f.name} f={f} />)}
        </ul>
      </div>
    </div>
  )
}

/* ---------- 全屏查看 ---------- */
function FullView() {
  return (
    <div className="flex h-[300px] w-[560px] flex-col overflow-hidden rounded-2xl border border-line-strong bg-main shadow-card">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="grid size-7 place-items-center rounded-lg bg-accent-50 text-accent-600"><Globe className="size-4" /></span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">att-monitor.html</span>
        <span className="flex rounded-lg bg-hover p-0.5 text-[12px]">
          <span className="rounded-full bg-surface px-2.5 py-0.5 font-medium text-ink shadow-soft">排版</span>
          <span className="px-2.5 py-0.5 text-ink-secondary">源码</span>
        </span>
        <Button size="sm" variant="secondary"><ExternalLink /> 浏览器打开</Button>
        <IconButton size="sm" label="下载"><Download /></IconButton>
        <IconButton size="sm" label="退出全屏（Esc）"><Minimize2 /></IconButton>
        <IconButton size="sm" label="关闭"><X /></IconButton>
      </div>
      <div className="flex-1 bg-surface p-4">
        <div className="mb-2 h-4 w-48 rounded-md bg-sunken" />
        <div className="grid grid-cols-6 gap-1.5">
          {Array.from({ length: 30 }, (_, i) => (
            <div key={i} className={cn('h-5 rounded-md', i % 7 === 3 ? 'bg-status-error/20' : 'bg-hover')} />
          ))}
        </div>
      </div>
    </div>
  )
}

function Col({ title, w, children }: { title: string; w: string; children: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-2', w)}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="rounded-2xl border border-line bg-canvas p-4">{children}</div>
    </div>
  )
}

export function V38FileCardsMock() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-5">
        <Col title="现在" w="w-[400px]"><NowChat /></Col>
        <Col title="A：回复不套气泡，文件按类型（推荐）" w="w-[460px]"><ChatA /></Col>
        <Col title="B：回复和文件装进一张浅卡" w="w-[460px]"><ChatB /></Col>
      </div>
      <div className="flex items-start gap-5">
        <Col title="点「全屏查看」：铺满窗口，可切源码、跳系统浏览器" w="w-[600px]"><FullView /></Col>
        <div className="flex max-w-[560px] flex-col gap-1.5 pt-8 text-[12px] leading-5 text-ink-secondary">
          <p>• 网页 HTML：全屏查看 + 系统浏览器打开（先存成临时文件再交给系统，脚本照常跑）。</p>
          <p>• PDF：全屏查看 + 系统程序打开。Markdown、文本、代码：侧栏阅读，侧栏顶部也有全屏。</p>
          <p>• zip、docx、xlsx 等：不再给「预览」，改成「系统打开」，标注「不支持预览」。</p>
          <p>• 副标题不再显示 /api/files/… 这种长链接，改成「类型 · 大小」。</p>
          <p>• 工具调用「发送文件 完成」缩成一行小字，不再单独占一张卡。</p>
          <p className="text-ink-muted">全屏是应用内铺满窗口的浮层；系统浏览器窗口画不出来。</p>
        </div>
      </div>
    </div>
  )
}
