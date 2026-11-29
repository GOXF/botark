import { useCallback, type ReactNode } from 'react'
import { create } from 'zustand'
import { DocumentCanvasPane, type NativeDocumentTarget } from '@/components/chat/NativeDocumentDialog'
import type { Bot } from '@/types'
import type { RoomMember } from './model'

/**
 * GOXF 阅读体验: the group chat's right-side reading canvas, the same
 * DocumentCanvasPane ChatArea opens for a long reply, a file or a picture.
 * Kept per room so another group never shows this one's document.
 */
export const useRoomDocument = create<{ roomId?: string; target: NativeDocumentTarget | null }>(() => ({ target: null }))

export function openRoomDocument(roomId: string, target: NativeDocumentTarget | null): void {
  useRoomDocument.setState({ roomId, target })
}

/** Opener for one member's message: fills in the member's account and platform like MessageBubble. */
export function useOpenRoomDocument(roomId: string, member?: RoomMember, bot?: Bot) {
  const accountId = member?.accountId ?? ''
  const platformId = member?.platform ?? bot?.platformId
  const agentId = bot?.selectedAgentId
  return useCallback((target: Partial<NativeDocumentTarget> & { title: string }) => {
    openRoomDocument(roomId, {
      ...target,
      accountId: target.accountId || accountId,
      platformId: target.platformId ?? platformId,
      agentId: target.agentId ?? agentId
    })
  }, [roomId, accountId, platformId, agentId])
}

/** The room on the left, its open document on the right. */
export function RoomReadingLayout({ roomId, children }: { roomId: string; children: ReactNode }) {
  const target = useRoomDocument((s) => (s.roomId === roomId ? s.target : null))
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      {target && (
        <DocumentCanvasPane
          target={target}
          onClose={() => openRoomDocument(roomId, null)}
          onOpenNestedDoc={(next) => openRoomDocument(roomId, next)}
        />
      )}
    </div>
  )
}
