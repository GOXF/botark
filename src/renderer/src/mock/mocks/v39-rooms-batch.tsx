import type { ReactNode } from 'react'
import { useState } from 'react'
import { BookMarked, Brain, CircleCheck, CircleX, KeyRound, Pause, Play, RefreshCw, Square, TriangleAlert, WifiOff } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { NumberStepper } from '@/components/ui/Controls'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { MENU_SURFACE } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'

/**
 * v39：协作群聊这批 PR（#66 #69 #70 #71 #75 #76）的界面部分。只出图，用户说「开工」才写代码。
 * 每个导出一张图；画面用真组件和真类名拼，数据是假的。
 */
const noop = () => undefined

function Column({ title, caption, children, width = 340 }: { title: string; caption: string; children: ReactNode; width?: number }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-main p-3">{children}</div>
      <p className="px-1 text-[12px] text-ink-muted">{caption}</p>
    </div>
  )
}

function Avatar({ seed, color }: { seed: string; color: string }) {
  return <BotAvatar emoji="" seed={seed} avatarShape="blob" avatarColor={color} platformId="meta-muse" status="online" size="xs" ringClassName="ring-main" />
}

function Chip({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'ok' | 'bad' | 'warn'; children: ReactNode }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium [&_svg]:size-3',
      tone === 'neutral' && 'bg-sunken text-ink-secondary',
      tone === 'accent' && 'bg-accent-50 text-accent-700 dark:text-accent-400',
      tone === 'ok' && 'bg-status-online/10 text-status-online-ink',
      tone === 'bad' && 'bg-status-error/10 text-status-error-ink',
      tone === 'warn' && 'bg-status-attention/12 text-status-attention-ink')}>{children}</span>
  )
}

function Reply({ name, seed, color, tags, children, note }: { name: string; seed: string; color: string; tags?: ReactNode; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <Avatar seed={seed} color={color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-medium text-ink">{name}</span>{tags}
        </div>
        <div className="mt-0.5 text-[14px] leading-5 text-ink">{children}</div>
        {note && <div className="mt-1 text-[11px] text-ink-muted">{note}</div>}
      </div>
    </div>
  )
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="text-center text-[12px] text-ink-muted">{children}</div>
}

function Composer({ strip }: { strip?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {strip}
      <div className="flex h-11 items-center rounded-2xl border border-line-strong bg-surface px-3 text-[14px] text-ink-faint shadow-soft">
        发消息，@ 成员指定回答…
      </div>
    </div>
  )
}

function Strip({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-2 rounded-xl bg-hover px-3 text-[12px] text-ink-secondary">
      <span className="min-w-0 flex-1 truncate">{children}</span>{action}
    </div>
  )
}

function Header({ running, paused }: { running?: boolean; paused?: boolean }) {
  return (
    <div className="flex items-center gap-2 border-b border-line pb-2.5">
      <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">发布计划讨论</span>
      {running && !paused && <Button size="sm" onClick={noop}><Pause aria-hidden />暂停</Button>}
      {paused && <Button size="sm" onClick={noop}><Play aria-hidden />继续</Button>}
      {running && <Button size="sm" variant="ghost" onClick={noop}><Square aria-hidden />停止</Button>}
    </div>
  )
}

// ── #75 暂停 / 继续 + #69 自动来回计数 ─────────────────────────────

export function V39RoomPauseMock() {
  return (
    <div className="flex items-start gap-6">
      <Column title="1 进行中" caption="顶部「停止」拆成「暂停」和「停止」。输入框上方一行显示成员之间自动来回了几次、上限多少（#69）。">
        <Header running />
        <Reply name="码农" seed="a" color="blue" tags={<Chip>接力 #1</Chip>}>接口已经改好，@文案 帮忙写发布说明。</Reply>
        <Composer strip={<Strip>成员之间自动来回 3 / 20 次 · @文案 正在写</Strip>} />
      </Column>
      <Column title="2 已暂停" caption="说「暂停」或点按钮后：正在写的那条照收，之后不派新人。状态条换成「已暂停」，右侧「继续」。群里留一行灰字。">
        <Header running paused />
        <Reply name="文案" seed="b" color="violet" tags={<Chip>接力 #2</Chip>}>发布说明初稿写好了，@审稿 看一下。</Reply>
        <Notice>已暂停，进度已保留。发「继续」接着做。</Notice>
        <Composer strip={<Strip action={<Button size="sm" variant="primary" onClick={noop}><Play aria-hidden />继续</Button>}>
          已暂停 · 进度已保留 · 下一位 @审稿</Strip>} />
      </Column>
      <Column title="3 暂停中又说了话" caption="暂停期间发的消息不打断，先记在群里；继续后第一位成员会被告知这些消息。状态条上显示条数。">
        <Header running paused />
        <div className="ml-auto max-w-[80%] rounded-2xl bg-bubble-user px-3.5 py-2 text-[14px] text-canvas">补充：日期按北京时间写</div>
        <Composer strip={<Strip action={<Button size="sm" variant="primary" onClick={noop}><Play aria-hidden />继续</Button>}>
          已暂停 · 期间你发了 1 条，继续时转告</Strip>} />
      </Column>
    </div>
  )
}

// ── #69 到上限卡片 ────────────────────────────────────────────

function CapCard({ expired }: { expired?: boolean }) {
  const [limit, setLimit] = useState(30)
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3 shadow-soft">
      <div className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-status-attention" aria-hidden />
        <div className="min-w-0 flex-1 text-[13px] text-ink">
          成员之间已自动来回 20 次（上限），已停下。
          <div className="mt-0.5 text-[12px] text-ink-muted">待回复：@审稿</div>
        </div>
      </div>
      {expired ? (
        <p className="text-[12px] text-ink-muted">群里已经有新消息，这张卡片失效了。</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" onClick={noop}>继续</Button>
          <div className="flex items-center gap-1.5">
            <NumberStepper value={limit} onChange={setLimit} min={21} max={30} suffix="次" aria-label="新上限" />
            <Button size="sm" onClick={noop}>调高并继续</Button>
          </div>
        </div>
      )}
    </div>
  )
}

export function V39RoomCapMock() {
  return (
    <div className="flex items-start gap-6">
      <Column title="1 到上限" caption="代替现在的一段报错文字。「继续」= 不改上限、从待回复的人接着来一轮；「调高并继续」= 改群设置后接着来。">
        <Reply name="文案" seed="b" color="violet">@审稿 第三版改好了，再看一下。</Reply>
        <CapCard />
      </Column>
      <Column title="2 失效" caption="卡片带本轮 id。群里有了新消息或已重新开始，按钮收起，只留一行说明，避免点到旧的一轮。">
        <CapCard expired />
        <div className="ml-auto max-w-[80%] rounded-2xl bg-bubble-user px-3.5 py-2 text-[14px] text-canvas">先这样，明天再说</div>
      </Column>
    </div>
  )
}

// ── #76 评审结论标签 ──────────────────────────────────────────

export function V39RoomReviewMock() {
  return (
    <div className="flex items-start gap-6">
      <Column width={560} title="评审：不通过 → 返工 → 复验通过 → 定稿" caption="阶段标签后多一个结论小胶囊：通过（绿）、不通过（红）、未给结论（灰）。返工和复验用自己的阶段标签，标出第几次。到 2 次上限时群里留一行灰字。">
        <Reply name="码农" seed="a" color="blue" tags={<Chip>初稿</Chip>}>发布时间定在 12 月 8 日上午 10 点（美西时间）…</Reply>
        <Reply name="审稿" seed="c" color="green" tags={<><Chip>审阅 #1</Chip><Chip tone="bad"><CircleX aria-hidden />不通过</Chip></>}>
          1. 时间应写北京时间。<br />2. 少了回滚步骤。
        </Reply>
        <Reply name="码农" seed="a" color="blue" tags={<Chip>返工 #1·第 1 次</Chip>}>已改为 12 月 9 日 02:00（北京时间），补了回滚三步…</Reply>
        <Reply name="审稿" seed="c" color="green" tags={<><Chip>复验 #1·第 1 次</Chip><Chip tone="ok"><CircleCheck aria-hidden />通过</Chip></>}>两条都改好了。</Reply>
        <Reply name="主编" seed="d" color="orange" tags={<Chip tone="accent">定稿</Chip>}>最终版：……</Reply>
        <div className="border-t border-line pt-3">
          <Reply name="审稿" seed="c" color="green" tags={<><Chip>审阅 #2</Chip><Chip>未给结论</Chip></>} note="没有写「结论：通过 / 不通过」，按通过处理">看起来可以。</Reply>
        </div>
        <Notice>审阅 #1 返工 2 次仍未通过，已带意见继续。</Notice>
      </Column>
    </div>
  )
}

// ── #66 失败类型（成员卡片） ──────────────────────────────────

function MemberRow({ name, seed, color, kind, advice, action }: { name: string; seed: string; color: string; kind?: ReactNode; advice?: string; action?: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 rounded-xl px-2 py-1.5">
      <Avatar seed={seed} color={color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5"><p className="truncate text-[13px] font-medium text-ink">{name}</p>{kind}</div>
        {advice ? <p className="mt-0.5 text-[12px] text-ink-muted">{advice}</p> : <p className="truncate text-[11px] text-ink-muted">Muse · 在线</p>}
        {action && <div className="mt-1.5">{action}</div>}
      </div>
    </li>
  )
}

export function V39RoomFailureMock() {
  return (
    <div className="flex items-start gap-6">
      <Column title="成员区：最近一次失败" caption="成员名后显示失败类型（白名单文字，不显示平台原文），下面一行建议和一个处理按钮。下次成功回复后自动清掉。">
        <Section title="成员" tag="5/8" flush>
          <ul className="flex flex-col gap-0.5 px-2 pb-2">
            <MemberRow name="码农" seed="a" color="blue" />
            <MemberRow name="文案" seed="b" color="violet" kind={<Chip tone="warn"><TriangleAlert aria-hidden />额度不足</Chip>} advice="这一轮已交给 @审稿 接手。额度恢复前不会再派给 TA。" />
            <MemberRow name="审稿" seed="c" color="green" kind={<Chip tone="bad"><KeyRound aria-hidden />登录过期</Chip>} advice="重新登录后才能继续派活。" action={<Button size="sm" onClick={noop}>重新登录</Button>} />
            <MemberRow name="主编" seed="d" color="orange" kind={<Chip><WifiOff aria-hidden />网络或平台临时出错</Chip>} advice="还没收到回复，可以再发一次。" action={<Button size="sm" onClick={noop}><RefreshCw aria-hidden />重试</Button>} />
            <MemberRow name="运维" seed="e" color="teal" kind={<Chip tone="warn">被限流</Chip>} advice="平台让稍后再发，约 1 分钟后可重试。" />
          </ul>
        </Section>
      </Column>
      <Column title="气泡里的失败提示" caption="群里的失败行也只用白名单文字；原始报错收进「详情」，点开才看到。">
        <Notice>@文案 额度不足，已交给 @审稿 接手。<span className="text-accent-700 dark:text-accent-400">详情</span></Notice>
        <Notice>@主编 网络或平台临时出错，还没收到回复。<span className="text-accent-700 dark:text-accent-400">重试</span></Notice>
      </Column>
    </div>
  )
}

// ── #71 群记忆 ────────────────────────────────────────────────

export function V39RoomMemoryMock() {
  return (
    <div className="flex items-start gap-6">
      <Column title="1 右栏「群状态」" caption="右栏新分区，内容就是成员能查的群记忆：目标、已定、待办，加最近的决定。可手动编辑；总控收尾时会起草更新，你确认后才写入。">
        <Section title="群状态" tag="已更新 14:52" flush action={<Button size="sm" variant="ghost" onClick={noop}>编辑</Button>}>
          <div className="mx-4 mb-3 flex flex-col gap-2.5 text-[13px]">
            <div><div className="text-[12px] text-ink-muted">目标</div><div className="text-ink">12 月 9 日前上线新版发布流程</div></div>
            <div><div className="text-[12px] text-ink-muted">已定</div><div className="text-ink">时间一律写北京时间；回滚三步写进说明</div></div>
            <div><div className="text-[12px] text-ink-muted">待办</div><div className="text-ink">@运维 确认服务器窗口</div></div>
            <div>
              <div className="text-[12px] text-ink-muted">最近决定</div>
              <ul className="mt-1 flex flex-col gap-1 text-ink-secondary">
                <li>· 12-05 14:40 改用灰度发布（@码农）</li>
                <li>· 12-05 13:10 说明由 @文案 负责</li>
              </ul>
            </div>
          </div>
        </Section>
      </Column>
      <Column title="2 消息菜单「记为决定」" caption="任何一条消息的菜单里加一项，点了把这条摘要追加到「最近决定」。">
        <Reply name="码农" seed="a" color="blue">那就改用灰度发布，先放 10%。</Reply>
        <div className={cn(MENU_SURFACE, 'w-48 p-1')}>
          {['引用', '复制', '记为决定', '沉淀为群背景'].map((label) => (
            <div key={label} className={cn('flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-ink', label === '记为决定' && 'bg-surface-hover')}>
              {label === '记为决定' && <BookMarked className="size-4 text-ink-muted" aria-hidden />}{label}
            </div>
          ))}
        </div>
      </Column>
      <Column title="3 成员查了群记忆" caption="成员用 room_memory 查记忆时，群里只留一行灰字（查询本身在本机跑，不进提示词）。点开看查到了什么。">
        <div className="flex items-center gap-1.5 text-[12px] text-ink-muted"><Brain className="size-3.5" aria-hidden />@审稿 查了群记忆：「发布时间」· 2 条</div>
        <Reply name="审稿" seed="c" color="green">按之前定的，时间写北京时间：12 月 9 日 02:00。</Reply>
      </Column>
    </div>
  )
}

// ── #70 派人方式 ──────────────────────────────────────────────

export function V39RoomRoutingMock() {
  const [mode, setMode] = useState<'simple' | 'score'>('simple')
  return (
    <div className="flex items-start gap-6">
      <Column title="1 群设置：派人方式" caption="新群默认「简单派人」：@ 谁谁答，引用谁谁答，其余交总控。「按专长自动选」是现在的打分方式。旧群保持按专长。">
        <Section title="调度" flush>
          <div className="mx-4 mb-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-ink-secondary">派人方式</span>
              <SegmentedControl value={mode} onValueChange={setMode} size="sm" aria-label="派人方式"
                options={[{ value: 'simple', label: '简单派人' }, { value: 'score', label: '按专长自动选' }]} />
            </div>
            <p className="text-[12px] text-ink-muted">@ 谁就谁答；引用谁的消息就谁答；都没有就交给总控。</p>
          </div>
        </Section>
      </Column>
      <Column title="2 按专长：简介为空的提示" caption="选「按专长自动选」时，没写简介的成员名下一行提示，点了直接编辑简介。">
        <Section title="成员" tag="3/8" flush>
          <ul className="flex flex-col gap-0.5 px-2 pb-2">
            <MemberRow name="码农" seed="a" color="blue" />
            <MemberRow name="文案" seed="b" color="violet" advice="还没写简介，自动选人时很难选中 TA。" action={<Button size="sm" onClick={noop}>写一句简介</Button>} />
            <MemberRow name="审稿" seed="c" color="green" />
          </ul>
        </Section>
      </Column>
      <Column title="3 「谁来答」那行" caption="用户消息下的原因行写清为什么。">
        <div className="ml-auto max-w-[80%] rounded-2xl bg-bubble-user px-3.5 py-2 text-[14px] text-canvas">帮我看看发布说明</div>
        <div className="text-right text-[11px] text-ink-muted">交给总控 主编 · 没有指定成员</div>
        <div className="ml-auto max-w-[80%] rounded-2xl bg-bubble-user px-3.5 py-2 text-[14px] text-canvas">你们谁能改 React 前端的 bug</div>
        <div className="text-right text-[11px] text-ink-muted">由 码农 回答 · 匹配「React、前端、bug」</div>
      </Column>
    </div>
  )
}
