import './v37-ui-kit.css'
import type { ReactNode } from 'react'
import type { PlatformDescriptor } from '@adapters/types'
import { Bell, Copy, Pencil, Plus, Search, Settings, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { Field, TextInput } from '@/components/ui/Field'
import { InlineEdit } from '@/components/ui/InlineEdit'
import { Select } from '@/components/ui/Select'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/Menu'
import { Dialog } from '@/components/ui/Dialog'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { NumberStepper, SwitchPill } from '@/components/ui/Controls'
import { StatusBadge, StatusDot, UnreadBadge } from '@/components/ui/Status'
import { AccountAvatar, BotAvatar } from '@/components/ui/Avatar'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'
import { PlatformGlyph } from '@/components/ui/PlatformGlyph'

/**
 * v37 UI kit：components/ui 每个组件的各状态放一张图（换皮 PR A+B 改前 / 改后对比）。
 * 「悬停 / 聚焦 / 按下」由截图脚本用 CDP forcePseudoState 按 data-force 强制，不是手写样式。
 * BotAvatarEditorDialog 是弹窗，与 Dialog 同时打开会互相抢焦点，本图不放（其分段切换与 SegmentedControl 同款）。
 */
const noop = () => {}
const COLS = ['默认', '悬停', '聚焦', '禁用', '出错 / 其他']
const STATUSES = ['online', 'busy', 'attention', 'offline', 'error'] as const
const OPTS = [
  { value: 'claude', label: 'Claude' },
  { value: 'gpt', label: 'GPT-5' },
  { value: 'hark', label: 'Hark', description: '浏览器 Bot' }
]
const glyph = (name: string, ok: boolean) =>
  ({ id: `mock-${name}`, name, monogram: name.slice(0, 2), availability: ok ? 'available' : 'unavailable' }) as unknown as PlatformDescriptor

function Boom(): ReactNode {
  throw new Error('mock render failure')
}

function Row({ name, children }: { name: string; children: ReactNode[] }) {
  return (
    <>
      <div className="self-center text-[12px] font-medium text-ink-secondary">{name}</div>
      {children.map((c, i) => (
        <div key={i} className="flex min-h-10 flex-wrap items-center gap-2">
          {c}
        </div>
      ))}
    </>
  )
}

const btn = (variant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-confirm', label: string) => [
  <Button key="d" variant={variant}>{label}</Button>,
  <Button key="h" variant={variant} data-force="hover">{label}</Button>,
  <Button key="f" variant={variant} data-force="focus-visible">{label}</Button>,
  <Button key="x" variant={variant} disabled>{label}</Button>,
  <Button key="a" variant={variant} data-force="active">按下</Button>
]

export function V37UiKitMock() {
  return (
    <div id="v37-kit" className="w-[1360px] bg-canvas p-6 text-ink">
      <div className="mb-4 text-[17px] font-semibold">components/ui · 状态总表</div>
      <div className="grid grid-cols-[150px_repeat(5,1fr)] gap-x-4 gap-y-3 rounded-2xl bg-main p-5">
        <div />
        {COLS.map((c) => (
          <div key={c} className="text-[12px] text-ink-muted">{c}</div>
        ))}
        <Row name="Button primary">{btn('primary', '发送')}</Row>
        <Row name="Button secondary">{btn('secondary', '取消')}</Row>
        <Row name="Button ghost">{btn('ghost', '更多')}</Row>
        <Row name="Button danger">{btn('danger', '删除')}</Row>
        <Row name="Button danger-confirm">{btn('danger-confirm', '确认删除')}</Row>
        <Row name="Button 尺寸">
          {[
            <Button key="s" size="sm" variant="primary"><Plus />sm</Button>,
            <Button key="m" size="md" variant="secondary"><Plus />md</Button>,
            <Button key="l" size="lg" variant="secondary">lg</Button>,
            <span key="e" />,
            <span key="e2" />
          ]}
        </Row>
        <Row name="IconButton">
          {[
            <><IconButton label="设置"><Settings /></IconButton><IconButton label="搜索" size="sm"><Search /></IconButton></>,
            <IconButton key="h" label="设置" data-force="hover"><Settings /></IconButton>,
            <IconButton key="f" label="设置" data-force="focus-visible"><Settings /></IconButton>,
            <IconButton key="x" label="设置" disabled><Settings /></IconButton>,
            <><IconButton label="通知" active><Bell /></IconButton><span className="text-[11px] text-ink-muted">active</span></>
          ]}
        </Row>
        <Row name="IconButton round">
          {[
            <IconButton key="d" label="新建" round><Plus /></IconButton>,
            <IconButton key="h" label="新建" round data-force="hover"><Plus /></IconButton>,
            <IconButton key="f" label="新建" round data-force="focus-visible"><Plus /></IconButton>,
            <IconButton key="x" label="新建" round disabled><Plus /></IconButton>,
            <span key="e" />
          ]}
        </Row>
        <Row name="TextInput">
          {[
            <TextInput key="d" placeholder="输入 Bot 名称" />,
            <TextInput key="h" placeholder="输入 Bot 名称" data-force="hover" />,
            <TextInput key="f" defaultValue="架构评审" data-force="focus" />,
            <TextInput key="x" placeholder="不可编辑" disabled />,
            <TextInput key="e" placeholder="名称不能为空" invalid />
          ]}
        </Row>
        <Row name="Field">
          {[
            <Field key="a" label="群聊名称" hint="最多 40 个字"><TextInput placeholder="例如：架构评审" /></Field>,
            <Field key="b" label="代理地址" error="地址格式不对"><TextInput defaultValue="http//127.0.0.1" invalid /></Field>,
            <Field key="c" label="InlineEdit"><InlineEdit value="Claude 研究员" label="重命名" onCommit={noop} onDone={noop} /></Field>,
            <span key="e" />,
            <span key="e2" />
          ]}
        </Row>
        <Row name="Select field / pill / ghost">
          {[
            <Select key="d" value="claude" onValueChange={noop} options={OPTS} />,
            <span key="h" data-force="hover"><Select value="gpt" onValueChange={noop} options={OPTS} variant="pill" size="sm" /></span>,
            <span key="f" data-force="focus-visible" className="w-full"><Select value="" onValueChange={noop} options={OPTS} placeholder="选择模型" /></span>,
            <Select key="x" value="hark" onValueChange={noop} options={OPTS} disabled />,
            <Select key="g" value="hark" onValueChange={noop} options={OPTS} variant="ghost" size="xs" />
          ]}
        </Row>
        <Row name="SegmentedControl">
          {[
            <SegmentedControl key="a" value="chat" onValueChange={noop} options={[{ value: 'chat', label: '对话' }, { value: 'room', label: '群聊' }, { value: 'board', label: '看板' }]} />,
            <SegmentedControl key="b" value="b" pill={false} onValueChange={noop} options={[{ value: 'a', label: '列表' }, { value: 'b', label: '卡片' }]} />,
            <SegmentedControl key="c" value="a" size="xs" onValueChange={noop} options={[{ value: 'a', label: '浅色' }, { value: 'b', label: '深色' }, { value: 'c', label: '跟随', disabled: true }]} />,
            <SegmentedControl key="d" value="a" size="md" pill={false} onValueChange={noop} options={[{ value: 'a', label: '手动' }, { value: 'b', label: '轮流' }]} />,
            <span key="e" />
          ]}
        </Row>
        <Row name="SwitchPill">
          {[
            <><SwitchPill checked onCheckedChange={noop} aria-label="开" /><SwitchPill checked={false} onCheckedChange={noop} aria-label="关" /></>,
            <span key="h" data-force="hover"><SwitchPill checked={false} onCheckedChange={noop} aria-label="悬停" /></span>,
            <span key="f" data-force="focus-visible"><SwitchPill checked onCheckedChange={noop} aria-label="聚焦" /></span>,
            <><SwitchPill checked disabled onCheckedChange={noop} /><SwitchPill checked={false} disabled onCheckedChange={noop} /></>,
            <><SwitchPill size="sm" checked onCheckedChange={noop} /><SwitchPill size="sm" checked={false} onCheckedChange={noop} /></>
          ]}
        </Row>
        <Row name="NumberStepper">
          {[
            <NumberStepper key="a" value={4} onChange={noop} suffix="轮" />,
            <span key="e" />,
            <NumberStepper key="b" value={8} onChange={noop} presets={[4, 8, 12]} />,
            <NumberStepper key="c" value={1} onChange={noop} disabled />,
            <span key="e2" />
          ]}
        </Row>
        <Row name="Status">
          {[
            <>{STATUSES.map((s) => <StatusDot key={s} status={s} />)}</>,
            <><StatusBadge status="online" /><StatusBadge status="busy" /></>,
            <><StatusBadge status="attention" /><StatusBadge status="offline" /></>,
            <StatusBadge key="e" status="error" />,
            <><UnreadBadge count={3} /><UnreadBadge count={128} /></>
          ]}
        </Row>
        <Row name="Avatar / PlatformGlyph">
          {[
            <><AccountAvatar name="GO XF" size="xs" /><AccountAvatar name="GO XF" size="sm" /><AccountAvatar name="Hark" size="md" status="online" /></>,
            <><BotAvatar seed="claude" size="sm" /><BotAvatar seed="gpt" size="md" status="busy" /></>,
            <><PlatformGlyph platform={glyph('Muse', true)} /><PlatformGlyph platform={glyph('Muse', true)} size="md" /><PlatformGlyph platform={glyph('Zeta', false)} size="md" /></>,
            <span key="e" />,
            <span key="e2" />
          ]}
        </Row>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_560px] gap-5">
        <div className="flex gap-5">
          <div className="h-[300px] w-[320px]">
            <Menu open modal={false}>
              <MenuTrigger asChild>
                <Button variant="secondary"><Pencil />Menu（展开）</Button>
              </MenuTrigger>
              <MenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
                <MenuLabel>Bot 操作</MenuLabel>
                <MenuItem hint="⌘R"><Pencil />重命名</MenuItem>
                <MenuItem><Copy />复制配置</MenuItem>
                <MenuItem disabled><Bell />通知（禁用）</MenuItem>
                <MenuSeparator />
                <MenuItem danger><Trash2 />删除 Bot</MenuItem>
              </MenuContent>
            </Menu>
          </div>
          <div className="h-[220px] w-[260px] overflow-hidden rounded-2xl border border-line bg-surface">
            <ErrorBoundary surface="右侧面板"><Boom /></ErrorBoundary>
          </div>
        </div>
        <div className="h-[330px]" />
      </div>
      <Dialog
        open
        onOpenChange={noop}
        title="新建群聊"
        description="选几个 Bot 一起讨论"
        showDescription
        onOpenAutoFocus={(e) => e.preventDefault()}
        footer={<><Button>取消</Button><Button variant="primary">创建</Button></>}
      >
        <Field label="群聊名称" hint="之后可以改"><TextInput placeholder="例如：架构评审" /></Field>
      </Dialog>
    </div>
  )
}
