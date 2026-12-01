import type { ReactNode } from 'react'
import { Check, Quote, Route, Undo2 } from 'lucide-react'
import { BotAvatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/cn'

/**
 * v30：自动模式没 @ 人时，按名字和简介挑了人回答（PR #48），在人发的消息下面说一声。
 * 左 = 现在；右 = 方案：气泡下多一行「由 @X 回答 · 匹配：…」，悬停说明怎么换人。
 * 没挑中（分不出谁更合适）时不显示，和现在一样。
 */
const metaButton = 'press inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11.5px] text-ink-muted hover:bg-hover hover:text-ink'

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[560px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function Human({ text, routed }: { text: string; routed?: { name: string; words: string[] } }) {
  return (
    <div className="flex w-full flex-col items-end gap-1">
      <div className="max-w-[76%] rounded-[20px] bg-bubble-user px-4 py-2.5 text-[14px] leading-[22px] break-words text-main">{text}</div>
      {routed && (
        <span
          title={`没有 @ 人，按成员的名字和简介挑了 @${routed.name}。想换人，直接 @ 他。`}
          className="inline-flex max-w-[76%] items-center gap-1 px-1 text-[11px] text-ink-muted"
        >
          <Route className="size-3 shrink-0" aria-hidden />
          <span className="shrink-0">由</span>
          <span className="min-w-0 max-w-[14em] truncate font-medium text-ink-secondary">@{routed.name}</span>
          <span className="shrink-0">回答 · 匹配：{routed.words.join('、')}</span>
        </span>
      )}
      <div className="flex items-center justify-end gap-1 px-1">
        <span className="px-1 text-[11.5px] text-ink-muted tabular-nums">14:52</span>
        <span className={metaButton}><Quote className="size-3" aria-hidden /> 引用</span>
        <span className={metaButton}><Undo2 className="size-3" aria-hidden /> 撤回</span>
        <span className="inline-flex items-center px-1 text-ink-muted"><Check className="size-3" aria-hidden /></span>
      </div>
    </div>
  )
}

function Reply({ name, seed, text }: { name: string; seed: string; text: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <BotAvatar emoji="🤖" seed={seed} platformId="meta-muse" size="sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[12px] font-medium text-ink">{name}</span>
        <div className={cn('w-fit rounded-2xl bg-bubble px-4 py-2.5 text-[13px] leading-5 text-ink')}>{text}</div>
      </div>
    </div>
  )
}

const LONG = '竞品与行业数据研究员 · research-team-lead@musestudio.io'

function Thread({ plan }: { plan: boolean }) {
  return (
    <>
      <Human text="给新品写一篇公众号文章，标题要吸引人" routed={plan ? { name: '文案', words: ['公众号文章', '标题'] } : undefined} />
      <Reply name="文案" seed="b" text="标题先给三个：《三分钟上手》《别再手动对账了》《一个按钮的事》。" />
      <Human
        text="帮我调研一下这三家竞品最近半年的定价变化，整理成数据表"
        routed={plan ? { name: LONG, words: ['调研', '竞品', '整理', '数据'] } : undefined}
      />
      <Reply name={LONG} seed="c" text="好，先拉三家官网和应用商店的历史价格。" />
      <Human text="你好" />
      <Reply name="码农" seed="a" text="你好，有什么要改的？" />
    </>
  )
}

export function V30RoomRoutedMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="群聊 · 现在"><Thread plan={false} /></Column>
        <Column title="群聊 · 方案：气泡下说明由谁回答"><Thread plan /></Column>
      </div>
      <p className="px-1 text-[12px] text-ink-muted">悬停那一行：「没有 @ 人，按成员的名字和简介挑了 @文案。想换人，直接 @ 他。」 「你好」分不出谁更合适，不显示，照旧由第一位在线成员回答。</p>
    </div>
  )
}
