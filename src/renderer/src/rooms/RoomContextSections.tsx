import { useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { createId } from '@shared/id'
import { Section } from '@/components/info/Section'
import { BotAvatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { SwitchPill } from '@/components/ui/Controls'
import { TextInput } from '@/components/ui/Field'
import { Select } from '@/components/ui/Select'
import { IconButton } from '@/components/ui/IconButton'
import { cn } from '@/lib/cn'
import { useBotStore } from '@/store/botStore'
import type { CollabRoom } from './model'
import { MAX_SHARED_SKILLS, ROLE_LIMIT, SHARED_CONTEXT_LIMIT, SKILL_NAME_LIMIT, type SharedSkill } from './roomContext'
import { allowChoice } from './handoffAllow'
import { setHandoffAllow, setMemberRole, setSharedContext, setSharedSkills } from './roomContextStore'

/**
 * GOXF 群共享背景（效果图 v32-room-context）：群设置里的「群背景」「成员视角」「群共享技能」三个分区。
 * 输入先存本地草稿，失焦时写进 store，避免打字时被规整（去空白/截断）打断。
 */
const AREA =
  'w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-[13px] leading-5 text-ink shadow-soft outline-none placeholder:text-ink-muted focus:border-accent-600'

function ContextSection({ room }: { room: CollabRoom }) {
  const saved = room.sharedContext ?? ''
  const [draft, setDraft] = useState(saved)
  useEffect(() => setDraft(saved), [saved, room.id])
  const commit = () => {
    if (draft !== saved) setSharedContext(room.id, draft)
  }
  return (
    <Section title="群背景">
      <div className="flex flex-col gap-2">
        <p className="text-[12px] text-ink-muted">所有成员共享，最多 {SHARED_CONTEXT_LIMIT} 字，超出时删掉最旧的内容</p>
        <textarea
          value={draft}
          rows={7}
          maxLength={SHARED_CONTEXT_LIMIT}
          placeholder="例如：项目是什么、目标用户、已定的结论……"
          aria-label="群背景"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          className={AREA}
        />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-ink-muted tabular-nums">{draft.length} / {SHARED_CONTEXT_LIMIT}</span>
          <Button size="sm" variant="ghost" disabled={!draft && !saved}
            onClick={() => { setDraft(''); setSharedContext(room.id, '') }}>
            <Trash2 aria-hidden /> 清空
          </Button>
        </div>
      </div>
    </Section>
  )
}

function RoleRow({ room, botId, name, seed, emoji, platform }: {
  room: CollabRoom; botId: string; name: string; seed: string; emoji?: string; platform: CollabRoom['members'][number]['platform']
}) {
  const saved = room.memberRoles?.[botId] ?? ''
  const [draft, setDraft] = useState(saved)
  useEffect(() => setDraft(saved), [saved, room.id])
  return (
    <div className="flex items-center gap-2.5">
      <BotAvatar emoji={emoji ?? '🤖'} seed={seed} platformId={platform} size="sm" />
      <span className="w-14 shrink-0 truncate text-[13px] text-ink" title={name}>{name}</span>
      <TextInput
        value={draft}
        maxLength={ROLE_LIMIT}
        placeholder="例如：安全审查"
        aria-label={`${name} 的视角`}
        className="h-8 text-[13px]"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== saved && setMemberRole(room.id, botId, draft)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {/* GOXF #102 可交给（效果图 v40-room-handoff-allow）；总控不受限，不显示。 */}
      {room.members.length > 1 && room.coordinatorId !== botId && (
        <Select
          value={allowChoice(room, botId)}
          onValueChange={(choice) => setHandoffAllow(room.id, botId, choice)}
          options={[
            { value: 'all', label: '所有人' },
            ...room.members.filter((m) => m.botId !== botId).map((m) => ({ value: m.botId, label: `只交给 @${m.name}` })),
            { value: 'none', label: '不派活' }
          ]}
          size="xs"
          variant="pill"
          aria-label={`${name} 可交给`}
          title="限制这位成员能把活派给谁"
          className="w-[132px] shrink-0"
        />
      )}
    </div>
  )
}

function RolesSection({ room }: { room: CollabRoom }) {
  const bots = useBotStore((s) => s.bots)
  return (
    <Section title="成员视角" count={room.members.length}>
      <div className="flex flex-col gap-2">
        <p className="text-[12px] text-ink-muted">每位成员从自己的角度发言；「可交给」限制他能把活派给谁</p>
        {room.members.map((m) => {
          const bot = bots.find((b) => b.id === m.botId)
          return (
            <RoleRow key={m.botId} room={room} botId={m.botId} name={m.name} seed={m.botId}
              emoji={bot?.emoji} platform={m.platform} />
          )
        })}
      </div>
    </Section>
  )
}

function SkillEditor({ initial, onSave, onCancel }: {
  initial?: SharedSkill; onSave: (name: string, content: string) => void; onCancel: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [content, setContent] = useState(initial?.content ?? '')
  const ok = name.trim() && content.trim()
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
      <TextInput value={name} maxLength={SKILL_NAME_LIMIT} placeholder="技能名称，例如：先给结论" aria-label="技能名称"
        className="h-8 text-[13px]" autoFocus onChange={(e) => setName(e.target.value)} />
      <textarea value={content} rows={4} placeholder="技能内容：成员要遵守的做法" aria-label="技能内容"
        onChange={(e) => setContent(e.target.value)} className={AREA} />
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" onClick={onCancel}>取消</Button>
        <Button size="sm" variant="primary" disabled={!ok} onClick={() => ok && onSave(name.trim(), content.trim())}>保存</Button>
      </div>
    </div>
  )
}

function SkillsSection({ room }: { room: CollabRoom }) {
  const skills = room.sharedSkills ?? []
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const full = skills.length >= MAX_SHARED_SKILLS
  const save = (next: SharedSkill[]) => setSharedSkills(room.id, next)
  return (
    <Section title="群共享技能" count={skills.length || undefined}
      action={
        <IconButton size="sm" label={full ? `最多 ${MAX_SHARED_SKILLS} 个技能` : '添加技能'} disabled={full || editing === 'new'}
          onClick={() => setEditing('new')}>
          <Plus aria-hidden />
        </IconButton>
      }>
      <div className="flex flex-col gap-1">
        <p className="text-[12px] text-ink-muted">启用的技能发给每位成员，合计约 4000 字封顶</p>
        {editing === 'new' && (
          <SkillEditor onCancel={() => setEditing(null)} onSave={(name, content) => {
            save([...skills, { id: createId('skill'), name, content, enabled: true }])
            setEditing(null)
          }} />
        )}
        {skills.length === 0 && editing !== 'new' && <p className="py-1 text-[12px] text-ink-muted">还没有技能</p>}
        {skills.map((s) => editing === s.id ? (
          <SkillEditor key={s.id} initial={s} onCancel={() => setEditing(null)} onSave={(name, content) => {
            save(skills.map((x) => (x.id === s.id ? { ...x, name, content } : x)))
            setEditing(null)
          }} />
        ) : (
          <div key={s.id} className="group flex items-center gap-2 rounded-lg px-1 py-1">
            <div className="min-w-0 flex-1">
              <p className={cn('truncate text-[13px] font-medium', s.enabled ? 'text-ink' : 'text-ink-muted')} title={s.name}>{s.name}</p>
              <p className="truncate text-[12px] text-ink-muted" title={s.content}>{s.content}</p>
            </div>
            <IconButton size="sm" label={`编辑 ${s.name}`} onClick={() => setEditing(s.id)}><Pencil aria-hidden /></IconButton>
            <IconButton size="sm" label={`删除 ${s.name}`} onClick={() => save(skills.filter((x) => x.id !== s.id))}>
              <Trash2 aria-hidden />
            </IconButton>
            <SwitchPill size="sm" checked={s.enabled} aria-label={`启用 ${s.name}`}
              onCheckedChange={(on) => save(skills.map((x) => (x.id === s.id ? { ...x, enabled: on } : x)))} />
          </div>
        ))}
      </div>
    </Section>
  )
}

/** 群设置「编排」页里的背景分区。 */
export function RoomContextSections({ room }: { room: CollabRoom }) {
  return (
    <>
      <ContextSection room={room} />
      <RolesSection room={room} />
      <SkillsSection room={room} />
      <p className="px-4 py-2 text-[12px] text-ink-muted">
        改了背景、技能或视角后，下一轮会把新内容发给每位成员一次；平时不重复发。
      </p>
    </>
  )
}
