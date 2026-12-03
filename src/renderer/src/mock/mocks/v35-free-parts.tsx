/*
 * v35 效果图：BoardUI 免费件按 goxf 档位重写（字号 7 档、圆角 5 档、颜色只用 token）。
 * 参考 BoardUI（https://github.com/BoardUI/boardui，MIT，Copyright 2026 BoardUI）的
 * agent-thinking、composer-loader、token-input、notification-center；开工后拆成正式组件。
 */
import './v35-free-parts.css'
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowUp, AtSign, Bell, CheckCircle2, FileText, Info, Plus, Sparkles, Square, XCircle } from 'lucide-react'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { MENU_SURFACE } from '@/components/ui/Menu'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { cn } from '@/lib/cn'

/* ───────────────────────── Agent Thinking ───────────────────────── */

type Variant = 'wave' | 'spin' | 'stars' | 'infinity'
const TONE = { muted: 'var(--color-ink-muted)', secondary: 'var(--color-ink-secondary)', accent: 'var(--color-accent-600)' }

function dotOpacities(variant: 'wave' | 'spin', phase: number) {
  return Array.from({ length: 9 }, (_, i) => {
    const col = i % 3
    const row = Math.floor(i / 3)
    const s = variant === 'wave' ? ((col + row) / 4) * 0.75 : (Math.atan2(row - 1, col - 1) / (2 * Math.PI) + 1) % 1
    const behind = (phase - s + 1) % 1
    return 0.12 + 0.88 * Math.max(0, 1 - behind / 0.3) ** 1.5
  })
}

function Dots({ variant }: { variant: 'wave' | 'spin' }) {
  const [phase, setPhase] = useState(0.45)
  useEffect(() => {
    const id = window.setInterval(() => setPhase((p) => (p + 1 / 8) % 1), 80)
    return () => window.clearInterval(id)
  }, [])
  return (
    <span aria-hidden className="grid shrink-0" style={{ gridTemplateColumns: 'repeat(3, 4px)', gap: 2 }}>
      {dotOpacities(variant, phase).map((o, i) => (
        <span key={i} className="size-1 bg-current" style={{ opacity: o, transition: 'opacity 220ms ease' }} />
      ))}
    </span>
  )
}

const STARS = [{ x: 50, y: 46, s: 1 }, { x: 18, y: 22, s: 0.55 }, { x: 82, y: 26, s: 0.45 }, { x: 78, y: 76, s: 0.55 }, { x: 22, y: 78, s: 0.4 }]
function Stars() {
  return (
    <span aria-hidden className="relative block size-[21px] shrink-0">
      {STARS.map((st, i) => {
        const size = 14 * st.s
        return (
          <svg key={i} viewBox="0 0 24 24" className="goxf-thinking-star absolute"
            style={{ width: size, height: size, left: `${st.x}%`, top: `${st.y}%`, marginLeft: -size / 2, marginTop: -size / 2,
              animationDuration: '1.4s', animationDelay: `${-0.55 - (i * 1.4 * 0.7) / 5}s` }}>
            <path d="M12 0C13 7 17 11 24 12C17 13 13 17 12 24C11 17 7 13 0 12C7 11 11 7 12 0Z" fill="currentColor" />
          </svg>
        )
      })}
    </span>
  )
}

const INF = 'M28 14C33 5 47 5 47 14C47 23 33 23 28 14C23 5 9 5 9 14C9 23 23 23 28 14Z'
function Infinity_() {
  return (
    <svg aria-hidden viewBox="0 0 56 28" className="shrink-0" style={{ width: 32, height: 16, margin: '0 -4px' }}>
      <path d={INF} fill="none" stroke="currentColor" strokeWidth={2.75} opacity={0.15} />
      <path d={INF} pathLength={100} fill="none" stroke="currentColor" strokeWidth={2.75} strokeLinecap="round"
        strokeDasharray="11 89" className="goxf-thinking-comet" style={{ animationDuration: '1.2s', animationDelay: '-0.4s' }} />
    </svg>
  )
}

export function AgentThinking({ variant = 'wave', label = '思考中', tone = 'secondary', seconds }: {
  variant?: Variant; label?: string; tone?: keyof typeof TONE; seconds?: number
}) {
  const color = TONE[tone]
  return (
    <div role="status" className="flex items-center gap-2.5" style={{ color, '--goxf-thinking-tone': color } as CSSProperties}>
      {(variant === 'wave' || variant === 'spin') && <Dots variant={variant} />}
      {variant === 'stars' && <Stars />}
      {variant === 'infinity' && <Infinity_ />}
      <span className="goxf-thinking-label text-[13px] font-medium">{label}</span>
      {seconds !== undefined && <span className="font-mono text-[11px] text-ink-faint tabular-nums">{seconds.toFixed(1)}s</span>}
    </div>
  )
}

/* ───────────────────────── Composer Loader ───────────────────────── */

export function ComposerLoader({ active, children, speed = 4.5, arc = 120, line = 2.5, bloom = 16 }: {
  active: boolean; children: ReactNode; speed?: number; arc?: number; line?: number; bloom?: number
}) {
  const gid = `goxf-cl-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const ref = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState({ w: 640, h: 52 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setBox({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const band = (arc / 360) * 100
  const r = box.h / 2
  const per = 2 * (box.w - box.h) + Math.PI * box.h
  const back = (px: number) => (px * 100) / per
  const stroke = (width: number, blur: number, opacity: number, len: number, backPx: number) => (
    <rect x={0} y={0} width={box.w} height={box.h} rx={r} pathLength={100} fill="none" stroke={`url(#${gid})`}
      strokeWidth={width} strokeLinecap="round" strokeDasharray={`${len} ${100 - len}`} className="goxf-loader-rect"
      filter={`url(#${gid}-b${blur})`}
      style={{ opacity, animationDuration: `${speed}s`, animationDelay: `${((len - band + back(backPx)) * speed) / 100 - 1.6}s` }} />
  )
  return (
    <div className="relative">
      <span aria-hidden className="absolute inset-0 rounded-full bg-surface shadow-card" />
      <span ref={ref} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
        style={{ opacity: active ? 1 : 0, transition: 'opacity 450ms ease' }}>
        <svg width="100%" height="100%" viewBox={`0 0 ${box.w} ${box.h}`} preserveAspectRatio="none" style={{ opacity: 0.7 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--color-glow-1)" />
              <stop offset="30%" stopColor="var(--color-glow-2)" />
              <stop offset="70%" stopColor="var(--color-glow-3)" />
              <stop offset="100%" stopColor="var(--color-glow-4)" />
            </linearGradient>
            {[14, 6, 1].map((b) => (
              <filter key={b} id={`${gid}-b${b}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={b === 1 ? 0.5 : b} /></filter>
            ))}
          </defs>
          {stroke(bloom * 2, 14, 0.3, band * 0.9, bloom + 16)}
          {stroke(line * 3.2, 6, 0.8, band * 0.95, 10)}
          {stroke(line, 1, 1, band, 0)}
        </svg>
      </span>
      <div className="relative">{children}</div>
    </div>
  )
}

/* ───────────────────────── Token Input（静态视觉） ───────────────────────── */

type Tok = { label: string; tone: 'accent' | 'neutral'; icon?: ReactNode }
const Chip = ({ t, selected }: { t: Tok; selected?: boolean }) => (
  <span className={cn('mx-px inline-flex items-center gap-1 rounded-md px-1 align-bottom text-[14px] font-medium whitespace-nowrap',
    t.tone === 'accent' ? 'bg-accent-50 text-accent-700 dark:text-accent-400' : 'bg-hover text-ink',
    selected && 'ring-2 ring-accent-600')}>
    {t.icon}{t.label}
  </span>
)

function PillComposer({ children, busy, send = true }: { children: ReactNode; busy?: boolean; send?: boolean }) {
  return (
    <div className="flex h-[52px] items-center gap-1 px-2">
      <IconButton label="添加附件"><Plus /></IconButton>
      <IconButton label="提及成员"><AtSign /></IconButton>
      <div className="min-w-0 flex-1 truncate px-1 text-[14px] leading-[22px] text-ink">{children}</div>
      {busy ? (
        <button type="button" aria-label="停止" className="grid size-9 shrink-0 place-items-center rounded-full bg-hover text-ink-secondary">
          <Square className="size-3.5 fill-current" />
        </button>
      ) : (
        <button type="button" aria-label="发送" disabled={!send}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-600 text-white disabled:opacity-35">
          <ArrowUp className="size-4" strokeWidth={2.25} />
        </button>
      )}
    </div>
  )
}

const T = {
  claude: { label: '@Claude', tone: 'accent' } as Tok,
  gpt: { label: '@GPT', tone: 'accent' } as Tok,
  skill: { label: '先给结论', tone: 'neutral', icon: <Sparkles className="size-3.5 opacity-80" /> } as Tok,
  file: { label: '架构草案.md', tone: 'neutral', icon: <FileText className="size-3.5 opacity-80" /> } as Tok
}

function MentionMenu() {
  const rows = [
    { name: 'Claude', note: '安全审查 · 在线', seed: 'a', on: true },
    { name: 'GPT', note: '性能与体积 · 在线', seed: 'b' },
    { name: 'Hark', note: '空闲', seed: 'c' }
  ]
  return (
    <div className={cn(MENU_SURFACE, 'w-64')}>
      <div className="px-2 pt-1 pb-1 text-[12px] text-ink-muted">成员</div>
      {rows.map((r) => (
        <div key={r.name} className={cn('flex items-center gap-2 rounded-md px-2 py-1.5', r.on && 'bg-hover')}>
          <BotAvatar emoji="🤖" seed={r.seed} platformId="hark" size="xs" />
          <span className="text-[13px] font-medium text-ink">{r.name}</span>
          <span className="ml-auto truncate text-[12px] text-ink-muted">{r.note}</span>
        </div>
      ))}
    </div>
  )
}

/* ───────────────────────── Notification Center ───────────────────────── */

type Status = 'neutral' | 'info' | 'success' | 'error'
const STATUS: Record<Status, { icon: ReactNode; cls: string }> = {
  neutral: { icon: <Bell className="size-5" />, cls: 'bg-sunken text-ink-secondary' },
  info: { icon: <Info className="size-5" />, cls: 'bg-status-busy/12 text-status-busy-ink' },
  success: { icon: <CheckCircle2 className="size-5" />, cls: 'bg-status-online/10 text-status-online-ink' },
  error: { icon: <XCircle className="size-5" />, cls: 'bg-status-error/10 text-status-error-ink' }
}
type Note = { id: string; title: string; desc: string; time: string; unread?: boolean; status?: Status; bot?: string; actions?: string[] }
const NOTES: Note[] = [
  { id: '1', bot: 'a', title: 'Claude 在「架构评审」@了你', desc: '结论已给出，等你确认要不要接给 GPT 评审。', time: '2 分钟前', unread: true, actions: ['去看看', '接给 GPT'] },
  { id: '2', status: 'error', title: 'Hark 账号掉线', desc: '点名它会失败，重新登录后恢复。', time: '8 分钟前', unread: true, actions: ['重新登录'] },
  { id: '3', status: 'success', title: '测试版 0.19.3 已下载', desc: '重启后生效，不影响正在跑的群聊。', time: '17:40' },
  { id: '4', status: 'info', title: '上游有 6 个新提交', desc: '可以同步上游，预计冲突 0 个。', time: '昨天' }
]

function NotificationCenter() {
  const [tab, setTab] = useState<'all' | 'mention' | 'system'>('all')
  const unread = NOTES.filter((n) => n.unread).length
  const count = (n: number) => <span className="ml-1 rounded-full bg-sunken px-1.5 text-[11px] text-ink-muted">{n}</span>
  return (
    <section aria-label="通知" className="flex w-[400px] flex-col overflow-hidden rounded-2xl border border-line bg-main shadow-pop">
      <div className="flex flex-col gap-3 p-4 pb-2">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-[15px] font-semibold text-ink">通知</h2>
            <p className="text-[13px] text-ink-muted">{unread} 条未读</p>
          </div>
          <Button size="sm" variant="ghost">全部已读</Button>
        </div>
        <SegmentedControl fullWidth size="sm" value={tab} onValueChange={setTab} aria-label="通知分类"
          options={[
            { value: 'all', label: <>全部{count(4)}</> },
            { value: 'mention', label: <>@我{count(1)}</> },
            { value: 'system', label: <>系统{count(3)}</> }
          ]} />
      </div>
      <div className="p-1.5 pt-0">
        <div className="flex flex-col gap-2 rounded-xl bg-sunken p-2">
          {NOTES.map((n) => (
            <article key={n.id} className="flex gap-3 rounded-xl bg-surface p-3 shadow-soft">
              {n.bot ? (
                <span className="grid size-10 shrink-0 place-items-center self-start"><BotAvatar emoji="🤖" seed={n.bot} platformId="hark" size="sm" /></span>
              ) : (
                <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', STATUS[n.status ?? 'neutral'].cls)}>
                  {STATUS[n.status ?? 'neutral'].icon}
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 text-[13px] font-medium text-ink">{n.title}</p>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[11px] whitespace-nowrap text-ink-faint">{n.time}</span>
                    {n.unread && <span aria-label="未读" className="size-2 rounded-full bg-accent-500" />}
                  </div>
                </div>
                <p className="text-[12px] text-ink-muted">{n.desc}</p>
                {n.actions && (
                  <div className="mt-1.5 flex gap-2">
                    {n.actions.map((a, i) => <Button key={a} size="sm" variant={i === 0 ? 'secondary' : 'ghost'}>{a}</Button>)}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ───────────────────────── 画面 ───────────────────────── */

function Card({ title, note, children, w = 'w-[520px]' }: { title: string; note?: string; children: ReactNode; w?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', w)}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-main p-5 shadow-soft">{children}</div>
      {note && <p className="px-1 text-[12px] text-ink-muted">{note}</p>}
    </div>
  )
}

export function V35ThinkingLoaderMock() {
  return (
    <div className="flex gap-6">
      <Card title="Agent Thinking · 四种指示" note="静态截图只看到一帧；实际点阵扫动、星星闪、无限符绕圈，文字有流光。">
        <AgentThinking variant="wave" label="Claude 正在思考" seconds={3.2} />
        <AgentThinking variant="spin" label="GPT 正在检查代码仓库" seconds={12.8} />
        <AgentThinking variant="stars" label="Hark 正在整理结论" tone="muted" />
        <AgentThinking variant="infinity" label="正在接力给 @GPT" tone="accent" />
        <div className="h-px bg-line" />
        <div className="flex items-start gap-2.5">
          <BotAvatar emoji="🤖" seed="a" platformId="hark" isWorking size="sm" />
          <div className="flex flex-col gap-1.5 pt-0.5">
            <span className="text-[12px] font-medium text-ink">Claude</span>
            <AgentThinking variant="wave" label="正在检查代码仓库" seconds={6.4} />
          </div>
        </div>
      </Card>
      <Card title="Composer Loader · 等回复时输入框外圈走光" w="w-[560px]" note="上：空闲；下：已发出、等成员回复（外圈一道彩光绕圈，450ms 淡入淡出）。">
        <ComposerLoader active={false}>
          <PillComposer>发消息，或输入 @ 点名…</PillComposer>
        </ComposerLoader>
        <ComposerLoader active>
          <PillComposer busy><span className="text-ink-muted">等待 @Claude 回复…</span></PillComposer>
        </ComposerLoader>
      </Card>
    </div>
  )
}

export function V35TokenNotifyMock() {
  return (
    <div className="flex items-start gap-6">
      <Card title="Token Input · @成员、技能、附件变成整块胶囊" w="w-[560px]" note="胶囊整块删除、可被方向键选中（蓝框为选中态）；输入 @ 弹出成员菜单。">
        <div className="rounded-full bg-surface shadow-card">
          <PillComposer>
            <Chip t={T.claude} /> 用 <Chip t={T.skill} /> 看看 <Chip t={T.file} />
          </PillComposer>
        </div>
        <div className="rounded-full bg-surface shadow-card">
          <PillComposer>
            <Chip t={T.gpt} selected /> 评审一下，然后 @C
          </PillComposer>
        </div>
        <div className="pl-24"><MentionMenu /></div>
      </Card>
      <div className="flex flex-col gap-2">
        <div className="px-1 text-[13px] font-semibold text-ink">Notification Center · 群聊与系统通知</div>
        <NotificationCenter />
      </div>
    </div>
  )
}
