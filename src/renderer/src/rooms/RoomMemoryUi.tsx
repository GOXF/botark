import { useEffect, useState } from 'react'
import { BookMarked, Brain, ChevronDown, Trash2, Undo2 } from 'lucide-react'
import { EmptyLine, Section } from '@/components/info/Section'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { MenuItem } from '@/components/ui/Menu'
import { cn } from '@/lib/cn'
import type { CollabRoom, RoomMessage } from './model'
import { MEMORY_STATE_LIMIT } from './roomMemory'
import {
  STATE_FIELDS, decisionLine, formatStateSections, isMemoryQueryMessage, memoryQueryLabel, memoryUpdatedAt,
  parseStateSections, recentDecisions, updatedTag, type StateSections
} from './roomMemoryView'
import { recordDecisionFromMessage, saveRoomMemoryEdit } from './roomContextStore'
import { showRoomFlash } from './RoomContextUi'

/**
 * GOXF 群记忆界面（#71，效果图 v39-room-memory）：
 * 1 右栏「群状态」分区 + 编辑弹窗；2 消息菜单「记为决定」；3 成员查了群记忆的一行灰字。
 * 记忆只按群存在 room.memory，成员用 room_memory.* 按需查；这里只是让用户看见、能改，不往提示词里推。
 */

const AREA =
  'w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-[13px] leading-5 text-ink shadow-soft outline-none placeholder:text-ink-muted focus:border-accent-600'

const PLACEHOLDER: Record<keyof StateSections, string> = {
  goal: '例如：12 月 9 日前上线新版发布流程',
  decided: '例如：时间一律写北京时间；回滚三步写进说明',
  todo: '例如：@运维 确认服务器窗口',
  other: ''
}

function StateField({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <div className="text-[12px] text-ink-muted">{label}</div>
      <div className="whitespace-pre-wrap break-words text-ink">{children}</div>
    </div>
  )
}

/** 右栏「群状态」：目标、已定、待办，加最近的决定。 */
export function RoomMemorySection({ room }: { room: CollabRoom }) {
  const [editing, setEditing] = useState(false)
  const memory = room.memory
  const sections = parseStateSections(memory?.state?.text)
  const decisions = recentDecisions(memory)
  const total = memory?.recordedDecisions?.length ?? 0
  const filled = STATE_FIELDS.filter((f) => sections[f.key])
  const empty = !filled.length && !sections.other && !decisions.length
  return (
    <>
      <Section
        title="群状态"
        tag={updatedTag(memoryUpdatedAt(memory))}
        flush
        action={<Button size="sm" variant="ghost" onClick={() => setEditing(true)}>编辑</Button>}
      >
        {empty ? (
          <div className="px-3 py-2.5">
            <EmptyLine>还没有群状态。点「编辑」写目标、已定、待办；消息菜单「记为决定」可追加决定。成员需要时自己查，不会每轮发给成员。</EmptyLine>
          </div>
        ) : (
          <div className="mx-4 my-3 flex flex-col gap-2.5 text-[13px]">
            {filled.map((f) => <StateField key={f.key} label={f.label}>{sections[f.key]}</StateField>)}
            {sections.other && <StateField label={filled.length ? '其他' : '状态卡'}>{sections.other}</StateField>}
            {decisions.length > 0 && (
              <div>
                <div className="text-[12px] text-ink-muted">最近决定{total > decisions.length ? ` · 共 ${total} 条` : ''}</div>
                <ul className="mt-1 flex flex-col gap-1 text-ink-secondary">
                  {decisions.map((d) => <li key={d.id} className="break-words">· {decisionLine(d)}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </Section>
      <RoomMemoryEditDialog room={room} open={editing} onOpenChange={setEditing} />
    </>
  )
}

/** 编辑弹窗：三段文字写回 room.memory.state；决定可以删（保存时生效）。 */
export function RoomMemoryEditDialog({ room, open, onOpenChange }: { room: CollabRoom; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [draft, setDraft] = useState<StateSections>(() => parseStateSections(room.memory?.state?.text))
  const [removed, setRemoved] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    setDraft(parseStateSections(room.memory?.state?.text))
    setRemoved([])
    // 只在打开时取一次，编辑中成员的新决定不打断草稿。
  }, [open, room.id])
  const text = formatStateSections(draft)
  const length = [...text].length
  const over = length > MEMORY_STATE_LIMIT
  const decisions = [...(room.memory?.recordedDecisions ?? [])].reverse()
  const fields: Array<{ key: keyof StateSections; label: string }> = [
    ...STATE_FIELDS.map((f) => ({ key: f.key, label: f.label })),
    ...(draft.other ? [{ key: 'other' as const, label: '其他' }] : [])
  ]
  const save = () => {
    saveRoomMemoryEdit(room.id, text, removed)
    onOpenChange(false)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="编辑群状态"
      description="成员缺上文时用 room_memory 查到的就是这些内容；不会每轮发给成员。"
      showDescription
      footer={
        <>
          <span className={cn('mr-auto text-[12px] tabular-nums', over ? 'text-status-error-ink' : 'text-ink-muted')}>
            {length} / {MEMORY_STATE_LIMIT}{over ? ' · 超出部分保存时会被截掉' : ''}
          </span>
          <Button onClick={() => onOpenChange(false)}>取消</Button>
          <Button variant="primary" onClick={save}>保存</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={`room-memory-${f.key}`}>
            <textarea
              id={`room-memory-${f.key}`}
              value={draft[f.key]}
              rows={f.key === 'goal' ? 2 : 3}
              placeholder={PLACEHOLDER[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
              className={AREA}
            />
          </Field>
        ))}
        <div className="flex flex-col gap-1.5">
          <p className="text-[14px] font-medium text-ink">决定记录</p>
          {decisions.length ? (
            <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
              {decisions.map((d) => {
                const gone = removed.includes(d.id)
                return (
                  <li key={d.id} className="flex items-start gap-2 rounded-md px-1 py-0.5 hover:bg-surface-hover">
                    <span className={cn('min-w-0 flex-1 break-words py-1 text-[13px]', gone ? 'text-ink-disabled line-through' : 'text-ink-secondary')}>
                      {decisionLine(d)}
                    </span>
                    {gone ? (
                      <IconButton size="sm" label="恢复这条决定" onClick={() => setRemoved((r) => r.filter((id) => id !== d.id))}><Undo2 aria-hidden /></IconButton>
                    ) : (
                      <IconButton size="sm" label="删除这条决定" onClick={() => setRemoved((r) => [...r, d.id])}><Trash2 aria-hidden /></IconButton>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-[12px] text-ink-muted">还没有决定。在消息菜单里点「记为决定」追加。</p>
          )}
        </div>
      </div>
    </Dialog>
  )
}

/** 消息菜单「记为决定」。 */
export function DecisionMenuItem({ roomId, message }: { roomId: string; message: RoomMessage }) {
  if (message.notice || isMemoryQueryMessage(message)) return null
  return (
    <MenuItem
      title="把这条消息的摘要追加到群状态的「最近决定」"
      onSelect={() => {
        const result = recordDecisionFromMessage(roomId, message.id)
        showRoomFlash(roomId, result === 'added' ? '已记为决定' : result === 'exists' ? '这条已经记过了' : '没有可记的内容')
      }}
    >
      <BookMarked aria-hidden /> 记为决定
    </MenuItem>
  )
}

/** 成员查了群记忆：一行 12px 灰字，点开看查到的内容（只有这位成员收到它）。 */
export function RoomMemoryQueryLine({ message }: { message: RoomMessage }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mx-auto w-full max-w-[780px] pl-11 animate-veil-in">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 text-left text-[12px] text-ink-muted hover:bg-hover hover:text-ink-secondary"
      >
        <Brain className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{memoryQueryLabel(message)}</span>
        <ChevronDown className={cn('size-3 shrink-0 transition-transform duration-150', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <pre className="mt-1 max-h-56 overflow-auto rounded-lg border border-line bg-surface px-3 py-2 font-sans text-[12px] leading-[18px] whitespace-pre-wrap break-words text-ink-secondary">
          {message.text}
        </pre>
      )}
    </div>
  )
}
