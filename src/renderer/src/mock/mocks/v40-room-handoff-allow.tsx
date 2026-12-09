import { useState, type ReactNode } from 'react'
import { CornerDownRight } from 'lucide-react'
import { Section } from '@/components/info/Section'
import { BotAvatar } from '@/components/ui/Avatar'
import { TextInput } from '@/components/ui/Field'
import { Select } from '@/components/ui/Select'
import type { CollabRoom, RoomMember, RoomMessage } from '@/rooms/model'
import { RoomContextSections } from '@/rooms/RoomContextSections'
import { RoomTranscript } from '@/rooms/RoomTranscript'
import { useRooms } from '@/rooms/roomStore'

/**
 * v40：成员交接白名单（方案 #102，Tigerose / Orca「只唤醒名单里的人」）。
 * 左 = 现在：群设置「成员视角」真组件。
 * 右 = 方案：每行多一个「可交给」下拉（真 Select 组件，选项：所有人 / 具体成员 / 不派活）；
 *      下面是群聊里被名单挡下的 @ 显示成一行灰字（待写的新组件）。
 */
const member = (botId: string, name: string, platform: string): RoomMember =>
  ({ botId, name, accountId: `acc-${botId}`, platform } as RoomMember)
const MEMBERS = [member('g', 'Grok', 'grok'), member('d', 'Dot', 'grok'), member('k', 'Kimi', 'grok')]
const at = new Date(2026, 11, 7, 13, 20).getTime()
const ASK: RoomMessage = { id: 'h1', author: 'User', text: '写一份上线检查清单', createdAt: at }
const DRAFT: RoomMessage = { id: 'g1', author: 'Grok', authorBotId: 'g', createdAt: at + 60_000,
  text: '清单初稿：\n1. 回滚脚本\n2. 监控告警\n3. 灰度比例\n\n@Kimi 请看看灰度比例合不合适', handoffBotIds: [] }
const ROOM = { id: 'mock', title: '上线', members: MEMBERS, messages: [ASK, DRAFT], mode: 'auto', limit: 8, brief: '',
  memberRoles: { g: '写手', d: '数据', k: '安全审查' } } as CollabRoom
useRooms.setState({ rooms: [ROOM] })

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex w-[560px] flex-col gap-2">
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-main p-5">{children}</div>
    </div>
  )
}

type Allow = 'all' | 'none' | string
const optionsFor = (self: string) => [
  { value: 'all', label: '所有人' },
  ...MEMBERS.filter((m) => m.botId !== self).map((m) => ({ value: m.botId, label: `只交给 @${m.name}` })),
  { value: 'none', label: '不派活' }
]

/** 待写：成员视角每行加「可交给」。 */
function RoleRowWithAllow({ m, initial }: { m: RoomMember; initial: Allow }) {
  const [allow, setAllow] = useState<Allow>(initial)
  return (
    <div className="flex items-center gap-2.5">
      <BotAvatar emoji="🤖" seed={m.botId} platformId={m.platform} size="sm" />
      <span className="w-14 shrink-0 truncate text-[13px] text-ink">{m.name}</span>
      <TextInput value={ROOM.memberRoles?.[m.botId] ?? ''} readOnly aria-label={`${m.name} 的视角`} className="h-8 text-[13px]" />
      <Select value={allow} onValueChange={setAllow} options={optionsFor(m.botId)} size="xs" variant="pill"
        aria-label={`${m.name} 可交给`} className="w-[132px] shrink-0" />
    </div>
  )
}

/** 待写：被名单挡下的 @。 */
function BlockedLine({ from, to }: { from: string; to: string }) {
  return (
    <div className="mx-auto w-full max-w-[780px] pl-11">
      <div title="可在群设置「成员视角」里改" className="flex items-center gap-1.5 px-1 py-0.5 text-[12px] text-ink-muted">
        <CornerDownRight className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">@{to} 不在 @{from} 的可交给名单里，没有转交</span>
      </div>
    </div>
  )
}

export function V40RoomHandoffAllowMock() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-6">
        <Column title="群设置 · 现在"><RoomContextSections room={ROOM} /></Column>
        <Column title="群设置 · 方案：每位成员多一个「可交给」">
          <Section title="成员视角" count={MEMBERS.length}>
            <div className="flex flex-col gap-2">
              <p className="text-[12px] text-ink-muted">每位成员从自己的角度发言；「可交给」限制他能把活派给谁</p>
              <RoleRowWithAllow m={MEMBERS[0]!} initial="d" />
              <RoleRowWithAllow m={MEMBERS[1]!} initial="all" />
              <RoleRowWithAllow m={MEMBERS[2]!} initial="none" />
            </div>
          </Section>
        </Column>
      </div>
      <Column title="群聊 · 方案：名单外的 @ 不送达">
        <RoomTranscript roomId="mock" members={MEMBERS} messages={[ASK, DRAFT]} onMentionReply={() => {}} onExport={() => {}} />
        <BlockedLine from="Grok" to="Kimi" />
      </Column>
      <p className="px-1 text-[12px] text-ink-muted">Grok 只能交给 Dot，所以「@Kimi 请看看」没有转交。总控座位和用户自己 @ 谁不受名单限制。</p>
    </div>
  )
}
