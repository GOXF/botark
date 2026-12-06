import { useEffect } from 'react'
import { BookmarkPlus, MessageSquarePlus } from 'lucide-react'
import { create } from 'zustand'
import { Button } from '@/components/ui/Button'
import { MenuItem } from '@/components/ui/Menu'
import type { RoomMessage } from './model'
import { NEW_TOPIC_TEXT, SHARED_CONTEXT_LIMIT } from './roomContext'
import { distillToContext, startNewTopic } from './roomContextStore'
import { useRooms } from './roomStore'

/**
 * GOXF 群共享背景的群聊内界面（效果图 v32-room-context）：
 * 顶部「新话题」按钮、新话题分界线、消息菜单「沉淀为群背景」和成功后的提示。
 */

/** 沉淀成功后的短提示（只在内存里，不进聊天记录）。 */
const useContextFlash = create<{ flash: Record<string, string> }>(() => ({ flash: {} }))

/** GOXF：群聊里的短提示，「记为决定」（RoomMemoryUi）也用。 */
export function showRoomFlash(roomId: string, text: string) {
  useContextFlash.setState((s) => ({ flash: { ...s.flash, [roomId]: text } }))
}

export function RoomContextFlash({ roomId }: { roomId: string }) {
  const text = useContextFlash((s) => s.flash[roomId])
  useEffect(() => {
    if (!text) return
    const timer = window.setTimeout(() => {
      useContextFlash.setState((s) => {
        const { [roomId]: _gone, ...rest } = s.flash
        return { flash: rest }
      })
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [roomId, text])
  if (!text) return null
  return (
    <div className="pointer-events-none flex justify-center pt-2" role="status">
      <p className="rounded-full bg-sunken px-3 py-1 text-[12px] text-ink-secondary animate-veil-in">{text}</p>
    </div>
  )
}

/** 消息菜单里的「沉淀为群背景」。 */
export function DistillMenuItem({ roomId, message }: { roomId: string; message: RoomMessage }) {
  if (message.notice) return null
  return (
    <MenuItem
      title="把这条消息的摘要追加到群背景末尾"
      onSelect={() => {
        const count = distillToContext(roomId, [message.id])
        if (!count) return showRoomFlash(roomId, '没有可沉淀的内容')
        const room = useRooms.getState().rooms.find((r) => r.id === roomId)
        showRoomFlash(roomId, `已沉淀到群背景 · ${room?.sharedContext?.length ?? 0} / ${SHARED_CONTEXT_LIMIT} 字`)
      }}
    >
      <BookmarkPlus aria-hidden /> 沉淀为群背景
    </MenuItem>
  )
}

/** 顶部「新话题」按钮。 */
export function NewTopicButton({ roomId, disabled }: { roomId: string; disabled?: boolean }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={disabled}
      title="所有成员换新会话，重新收到群背景；之前的消息不再发给成员"
      onClick={() => startNewTopic(roomId)}
    >
      <MessageSquarePlus aria-hidden /> 新话题
    </Button>
  )
}

export function isNewTopicMarker(message: RoomMessage): boolean {
  return Boolean(message.notice && message.localOnly && message.text === NEW_TOPIC_TEXT)
}

/** 新话题分界线。 */
export function NewTopicDivider() {
  return (
    <div className="mx-auto flex w-full max-w-[780px] items-center gap-3 py-1" role="separator" aria-label="新话题">
      <div className="h-px flex-1 bg-line" />
      <span className="text-[12px] text-ink-muted">新话题 · 成员已换新会话，群背景会重新发给每位成员</span>
      <div className="h-px flex-1 bg-line" />
    </div>
  )
}
