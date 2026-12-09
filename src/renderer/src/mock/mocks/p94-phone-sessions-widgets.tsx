import type { ReactNode } from 'react'
import { Check, Globe, Monitor, Search, ShieldCheck, Smartphone } from 'lucide-react'
import { OptionChips } from '@/components/chat/MessageBubble'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import type { ChatOptionWidget } from '@/types'

/**
 * p94（PR #94）电脑端：历史会话、选项按钮、互动卡片电脑端本来就有，这里只画「手机接进来」后新增/改动的地方：
 *  d1 会话列表：手机正在看的会话多一个「手机」标记；手机切换会话后电脑不跟着切（只提示一行）。
 *  d3 选项：真组件 OptionChips（已选态），下面新增一行「在手机上选的 · 时间」。
 *  d4 卡片：确认卡在手机上被点后，电脑上变成结果行并写明来源；进度卡电脑端不变。
 */

function Frame({ caption, children, width = 760 }: { caption: string; children: ReactNode; width?: number }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <p className="font-mono text-[11px] text-ink-muted">{caption}</p>
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function NewTag({ children }: { children: ReactNode }) {
  return <span className="ml-1 rounded-full bg-accent-50 px-1.5 py-px text-[11px] font-medium text-accent-600">{children}</span>
}

function PhoneTag() {
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-status-online/10 px-1.5 py-px text-[11px] font-medium text-status-online-ink">
      <Smartphone className="size-3" />手机在看
    </span>
  )
}

const SESSIONS = [
  { title: '周报第 48 周', preview: '已压缩到 196 字，其余不变。', time: '2026年12月6日 20:58', active: true, phone: false },
  { title: '安卓第三批的接口设计', preview: '会话列表建议按需拉取，每页 20 个…', time: '2026年12月6日 16:12', active: false, phone: true },
  { title: '北京周末去哪儿', preview: '推荐三条线路：颐和园、798、…', time: '2026年12月5日 21:40', active: false, phone: false }
]

export function P94D1SessionsMock() {
  return (
    <Frame caption="#94 电脑端 · 右侧「会话」：已有功能不变，新增「手机在看」标记和一行提示" width={420}>
      <div className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-[12px] text-ink-secondary shadow-soft">
        <Smartphone className="size-3.5 text-status-online-ink" />
        <span className="min-w-0 flex-1">手机切到了另一个会话，电脑不跟着切</span>
        <span className="shrink-0"><NewTag>新增</NewTag></span>
      </div>
      <div className="flex w-full items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink-muted">
        <Search className="size-3.5" />搜索会话内容
      </div>
      <ul className="flex w-full flex-col gap-2">
        {SESSIONS.map((s) => (
          <li key={s.title} className={cn('rounded-lg border p-2.5', s.active ? 'border-accent-600/60 bg-accent-50/30' : 'border-line/60 bg-surface/40')}>
            <div className="flex items-center gap-1.5">
              <p className="min-w-0 truncate text-[13px] font-medium text-ink">{s.title}</p>
              {s.phone && <PhoneTag />}
            </div>
            <p className="mt-0.5 truncate text-[12px] text-ink-secondary">{s.preview}</p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{s.time}{s.active ? ' · 当前会话' : ''}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant={s.active ? 'secondary' : 'primary'}>{s.active ? '刷新历史' : '打开对话'}</Button>
              <Button size="sm">置顶</Button>
              <Button size="sm">重命名</Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-ink-muted">手机端看到的列表就是这里的数据（标题、预览、时间），按需分页拉取。</p>
    </Frame>
  )
}

const PICKED: ChatOptionWidget = {
  kind: 'option', widgetId: 'w1', buttonStyle: 'dotted_lines', baseVersion: 1,
  options: ['G1 · 07:00 出发', 'G3 · 09:00 出发', 'G7 · 11:00 出发'], selectedText: 'G3 · 09:00 出发'
}
const OPEN: ChatOptionWidget = {
  kind: 'option', widgetId: 'w2', buttonStyle: 'dotted_lines', baseVersion: 1,
  options: ['靠窗', '过道', '都行'], customInputPlaceholder: '自己写'
}

export function P94D3OptionsMock() {
  const msg = { botId: 'mock', id: 'm1' }
  return (
    <Frame caption="#94 电脑端 · 选项：真组件 OptionChips，已选后多一行「在哪儿选的」">
      <div className="self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">帮我订周六去上海的高铁</div>
      <div className="max-w-[78%] rounded-[18px] bg-bubble px-3.5 py-2 text-[14px] leading-6 text-ink">周六上午有三个车次还有二等座，选哪个？</div>
      <OptionChips message={msg} widget={PICKED} />
      <p className="flex items-center gap-1 text-[12px] text-ink-muted">
        <Smartphone className="size-3.5" />在手机上选的 · 20:52<NewTag>新增</NewTag>
      </p>
      <div className="self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">G3 · 09:00 出发</div>
      <div className="max-w-[78%] rounded-[18px] bg-bubble px-3.5 py-2 text-[14px] leading-6 text-ink">好的，靠窗还是过道？</div>
      <OptionChips message={{ botId: 'mock', id: 'm2' }} widget={OPEN} />
      <p className="text-[12px] text-ink-muted">没选的选项两边都能点，谁先点算谁的；另一边随后变成已选态。</p>
    </Frame>
  )
}

function Card({ icon, tile, title, sub, children }: { icon: ReactNode; tile: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="flex w-[440px] flex-col gap-2 rounded-xl border border-line bg-surface p-3 shadow-soft">
      <div className="flex items-center gap-2.5">
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', tile)}>{icon}</span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-ink">{title}</span>
          <span className="block truncate text-[12px] text-ink-secondary">{sub}</span>
        </span>
      </div>
      {children}
    </div>
  )
}

export function P94D4CardsMock() {
  return (
    <Frame caption="#94 电脑端 · 互动卡片：确认卡在手机上答了 → 电脑这张卡收起成结果行并写来源；进度卡不变">
      <div className="self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">把这份周报传到我的 GitHub 仓库</div>
      <Card icon={<ShieldCheck className="size-4" />} tile="bg-status-online/10 text-status-online-ink" title="已允许一次：访问 github.com" sub="上传 周报-第48周.pdf">
        <p className="flex items-center gap-1 text-[12px] text-ink-muted">
          <Smartphone className="size-3.5" />在手机上点的 · 20:55<NewTag>新增</NewTag>
        </p>
      </Card>
      <Card icon={<Globe className="size-4" />} tile="bg-accent-50 text-accent-600" title="正在浏览器里上传" sub="github.com/GOXF/weekly · 第 3 步，共 5 步">
        <div className="h-1 w-full overflow-hidden rounded-full bg-hover"><div className="h-full w-3/5 rounded-full bg-accent-600" /></div>
        <div className="flex items-center gap-2">
          <Monitor className="size-3.5 text-ink-muted" />
          <span className="flex-1 text-[12px] text-ink-secondary">实时画面（电脑端已有）</span>
          <Button size="sm">打开</Button>
        </div>
      </Card>
      <p className="flex items-center gap-1 text-[12px] text-ink-muted">
        <Check className="size-3.5" />手机同步：只同步卡片的标题、状态和可点的按钮，实时画面不传。
      </p>
    </Frame>
  )
}
