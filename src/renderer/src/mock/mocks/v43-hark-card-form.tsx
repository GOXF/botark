import type { ReactNode } from 'react'
import { ExternalLink, Eye, Lock, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { TextInput } from '@/components/ui/Field'

/**
 * v43：原生聊天里 Hark 的绑卡请求（secure_screen secret.type card）。
 * 左 = 现在：卡片只有标题和「在网页里填」，没有可填的格子。
 * 右 = 方案：按表单自带的字段（全名 / 卡号 / 有效期 / CVV / 邮编）直接在卡片里填，
 *       和登录、密钥一样先存进 Hark 保险库，再把编号交给等待中的任务；存不进去就提示去网页里填。
 */
const TITLE = '甲骨文绑定用卡'
const HINT = '绑到甲骨文账号，用来升级 PAYG；绑卡时会预授权约 100 美元，随后撤销。'

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[460px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

function Head() {
  return (
    <div className="flex items-center gap-2">
      <Lock className="size-4 shrink-0 text-ink" aria-hidden />
      <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{TITLE}</span>
      <span className="size-1.5 shrink-0 rounded-full bg-status-attention" aria-label="待处理" />
      <IconButton size="sm" label="不需要了，收起" className="ml-auto text-ink-muted"><X aria-hidden /></IconButton>
    </div>
  )
}

function Now() {
  return (
    <section className="rounded-2xl border border-line bg-surface px-4 py-3.5 text-[12px] shadow-soft">
      <Head />
      <div className="mt-2.5 flex items-center gap-2">
        <Button size="sm" variant="secondary" className="ml-auto">在网页里填 <ExternalLink aria-hidden /></Button>
      </div>
    </section>
  )
}

/** 待写：绑卡表单，字段来自 Hark 表单本身。 */
function Proposed() {
  return (
    <section className="rounded-2xl border border-line bg-surface px-4 py-3.5 text-[12px] shadow-soft">
      <Head />
      <p className="mt-1 text-[13px] leading-4.5 text-ink-secondary">{HINT}</p>
      <form className="mt-3 flex w-full flex-col gap-1.5" autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        <TextInput placeholder="全名" aria-label="全名" className="h-8 w-full text-[13px]" />
        <TextInput placeholder="卡号" aria-label="卡号" inputMode="numeric" className="h-8 w-full text-[13px]" />
        <div className="flex gap-1.5">
          <TextInput placeholder="有效期 MM/YY" aria-label="有效期" className="h-8 min-w-0 flex-1 text-[13px]" />
          <div className="relative min-w-0 flex-1">
            <TextInput placeholder="CVV" aria-label="CVV" type="password" className="h-8 w-full pr-8 text-[13px]" />
            <IconButton size="sm" label="显示" className="absolute top-1/2 right-1 size-6 -translate-y-1/2 text-ink-muted"><Eye /></IconButton>
          </div>
        </div>
        <TextInput placeholder="邮政编码" aria-label="邮政编码" className="h-8 w-full text-[13px]" />
        <div className="flex items-center gap-1.5">
          <Button type="submit" size="sm" variant="primary" disabled>保存</Button>
          <span className="text-[11px] text-ink-muted">五项填齐才能保存</span>
        </div>
      </form>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="text-[12px] text-ink-muted">存进你的 Hark 保险库，BotArk 不保存</span>
        <Button size="sm" variant="secondary" className="ml-auto">在网页里填 <ExternalLink aria-hidden /></Button>
      </div>
    </section>
  )
}

export function V43HarkCardFormMock() {
  return (
    <div className="flex gap-6">
      <Column title="绑卡请求 · 现在"><Now /></Column>
      <Column title="绑卡请求 · 方案：卡片里直接填"><Proposed /></Column>
    </div>
  )
}
