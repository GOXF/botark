import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { AlertCircle, ArrowUp, Paperclip, Plus, Square } from 'lucide-react'
import { usePromptSlashMenu } from '@/components/chat/PromptSlashMenu'
import { AttachmentChips } from '@/components/chat/AttachmentChips'
import type { DraftAttachment } from '@/components/chat/attachmentDraft'
import { composerDraft } from '@/components/chat/goxfComposerDrafts'
import { ImageLightbox } from '@/components/chat/ImageLightbox'
import { ArkMentionLoopSvg } from '@/components/ui/ArkGlyphs'
import { IconButton } from '@/components/ui/IconButton'
import { cn } from '@/lib/cn'
import { roomRecipient, type CollabRoom, type RoomMessage, type RoomReference } from './model'
import { roomSlackDestination, stopRoom, submitBrief } from './roomStore'
import { WorkspaceTools } from './WorkspaceTools'
import { ReferenceList, saveImage, type ImagePreview } from './RoomTranscript'
import { mentionCandidatesFor, RoomMentionMenu, withMention } from './RoomMentionMenu'
import { RoomConnectionNotice } from './RoomConnectionNotice'
import { RoomRunStatusStrip } from './RoomRunControls'
import {
  attachmentWarnings,
  MAX_ATTACHMENT_FILE_BYTES,
  MAX_ROOM_REFERENCES,
  prepareTextAttachments,
  type AttachmentSkipReason
} from './roomAttachments'
import {
  onRoomEvent,
  ROOM_APPEND_DRAFT,
  ROOM_APPEND_FILE,
  ROOM_INSERT_MENTION,
  ROOM_RESTORE_DRAFT,
  ROOM_SET_DRAFT,
  roomReferenceDraft,
  saveRoomReferenceDraft
} from './roomComposerEvents'

const MAX_COMPOSER_HEIGHT = 200

/** GOXF: the group chat's input box, split out of RoomView. Unsent text, files and references survive switching away. */
export function RoomComposer({ room, speaker, audience }: {
  room: CollabRoom
  speaker?: string
  audience?: string
}) {
  useDesktopLocale()
  const id = room.id
  // Shares Composer's draft cache under a room-scoped key.
  const [saved] = useState(() => composerDraft(`room:${id}`))
  const [text, setTextState] = useState(saved.text)
  const setText = useCallback((next: string | ((prev: string) => string)) =>
    setTextState((prev) => (saved.text = typeof next === 'function' ? next(prev) : next)), [saved])
  const [references, setReferencesState] = useState<RoomReference[]>(() => roomReferenceDraft(id))
  const setReferences = useCallback((next: (prev: RoomReference[]) => RoomReference[]) =>
    setReferencesState((prev) => {
      const list = next(prev)
      saveRoomReferenceDraft(id, list)
      return list
    }), [id])
  const [attachments, setAttachments] = useState<DraftAttachment[]>(saved.entries)
  const draft = saved.attachments
  useEffect(() => saved.bind(setAttachments), [saved])
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [dragging, setDragging] = useState(false)
  const [multiline, setMultiline] = useState(false)
  const [mentionCursor, setMentionCursor] = useState(0)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  // Upstream #254: text files read into the brief as references (every member reads them in the prompt).
  const textFileInputRef = useRef<HTMLInputElement>(null)
  const [readingFiles, setReadingFiles] = useState(false)
  const [attachFeedback, setAttachFeedback] = useState<string[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const resize = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT)}px`
    setMultiline(el.scrollHeight > 40)
  }, [])

  useLayoutEffect(() => {
    resize()
  }, [text, resize])

  const focusSoon = useCallback(() => requestAnimationFrame(() => {
    resize()
    textareaRef.current?.focus()
  }), [resize])

  const insertMention = useCallback((memberName: string) => {
    setText((previous) => withMention(previous, memberName))
    setMentionCursor(0)
    focusSoon()
  }, [setText, focusSoon])

  useEffect(() => {
    const off = [
      onRoomEvent<{ reference: RoomReference }>(ROOM_APPEND_DRAFT, id, ({ reference }) => {
        setReferences((prev) => [...prev, reference])
        focusSoon()
      }),
      onRoomEvent<{ message: RoomMessage }>(ROOM_RESTORE_DRAFT, id, ({ message }) => {
        setText(message.text)
        setReferences(() => message.references ?? [])
        focusSoon()
      }),
      onRoomEvent<{ name: string }>(ROOM_INSERT_MENTION, id, ({ name }) => insertMention(name)),
      onRoomEvent<{ text: string }>(ROOM_SET_DRAFT, id, ({ text: next }) => {
        setText(next)
        focusSoon()
      }),
      onRoomEvent<{ file: File }>(ROOM_APPEND_FILE, id, ({ file }) => {
        void draft.add([file])
        focusSoon()
      })
    ]
    return () => off.forEach((stop) => stop())
  }, [id, draft, setText, setReferences, insertMention, focusSoon])

  const mentionCandidates = mentionCandidatesFor(text, room.members)
  const recipient = room.members.find((m) => m.botId === room.coordinatorId)?.name ?? room.title
  const prompts = usePromptSlashMenu(textareaRef, text, setText, resize, recipient, mentionCandidates.length > 0, room.id)

  const skipMessage = (reason: AttachmentSkipReason): string => {
    switch (reason) {
      case 'too-large': return desktopCopy("文件超过 {0} MB", "File exceeds {0} MB", [MAX_ATTACHMENT_FILE_BYTES / 1_000_000])
      case 'empty': return desktopCopy("空文件", "Empty file")
      case 'binary': return desktopCopy("不是文本文件（可用「添加附件」发给成员）", "Not a text file (use Attach files instead)")
      case 'read-failed': return desktopCopy("无法读取文件", "Could not read file")
      case 'too-many': return desktopCopy("文件数量过多", "Too many files")
    }
  }
  const pickTextFiles = async (picked: FileList | null): Promise<void> => {
    if (!picked || readingFiles) return
    setReadingFiles(true)
    try {
      const { added, skipped } = await prepareTextAttachments(Array.from(picked), references.length)
      if (added.length) {
        setReferences((prev) => [...prev, ...added].slice(0, MAX_ROOM_REFERENCES))
        focusSoon()
      }
      // Nothing is dropped silently: every skipped file is named.
      setAttachFeedback(skipped.map((s) => `${s.name}: ${skipMessage(s.reason)}`))
    } finally {
      setReadingFiles(false)
    }
  }

  const files = draft.forSend()
  // Upstream #254: no sending while text files are still being read.
  const canSend = !readingFiles && Boolean(files && (text.trim() || references.length || files.length))
  const warnings = attachmentWarnings(room.members, attachments.map((entry) => entry.file))
  const submit = () => {
    if (!canSend || !files) return
    void submitBrief(id, text, { references, attachments: files, followUp: true })
    setText('')
    setReferences(() => [])
    setAttachFeedback([])
    draft.clear()
    setMentionCursor(0)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (prompts.handleKey(e)) return
    if (mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setMentionCursor((c) => (c + 1) % mentionCandidates.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setMentionCursor((c) => (c - 1 + mentionCandidates.length) % mentionCandidates.length)
        return
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.nativeEvent.isComposing) {
        e.preventDefault()
        const picked = mentionCandidates[mentionCursor] ?? mentionCandidates[0]
        if (picked) insertMention(picked.name)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const slackDestination = roomSlackDestination(room)
  const hermesAccount = room.members.find((m) => m.platform === 'hermes')?.accountId

  return (
    <div className="shrink-0 px-6 pt-2 pb-5">
      <div className="relative mx-auto max-w-[820px] px-2">
        <RoomConnectionNotice members={room.members} />
        {/* GOXF #75: 进行中 / 已暂停 状态条 */}
        <RoomRunStatusStrip roomId={id} />
        {prompts.menu}
        <RoomMentionMenu candidates={mentionCandidates} cursor={mentionCursor} onHover={setMentionCursor} onPick={insertMention} />
        {preview && (
          <ImageLightbox src={preview.src} alt={preview.name} filename={preview.name}
            onSave={() => saveImage(preview)} onClose={() => setPreview(null)} />
        )}
        <div
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault()
              e.stopPropagation()
              setDragging(true)
            }
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return
            e.preventDefault()
            e.stopPropagation()
            setDragging(false)
            void draft.add(e.dataTransfer.files)
          }}
          className={cn(
            'border border-line-strong bg-surface p-[7px] shadow-card transition-[border-color,box-shadow,border-radius] duration-200',
            multiline || attachments.length > 0 ? 'rounded-[18px]' : 'rounded-[22px]',
            'focus-within:border-ink/20',
            dragging && 'border-accent-600 ring-4 ring-accent-100'
          )}
        >
          <AttachmentChips attachments={attachments} onRemove={(fileId) => draft.remove(fileId)} onPreview={setPreview} />
          {warnings.length > 0 && (
            <ul role="note" className="mb-1.5 flex flex-col gap-0.5 px-1">
              {warnings.map((w) => (
                <li key={w.member} className="flex items-start gap-1.5 text-[12px] text-status-attention-ink">
                  <AlertCircle className="mt-0.5 size-3 shrink-0" aria-hidden />
                  <span className="min-w-0 break-words">
                    {desktopCopy("@{0} 的平台不支持发送 {1}，它只会看到文件名", "@{0}'s platform can't receive {1}; it only sees the file name", [w.member, w.files.join('、')])}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {references.length > 0 && (
            <ReferenceList references={references} onRemove={(index) =>
              setReferences((prev) => prev.filter((_, i) => i !== index))
            } />
          )}
          {attachFeedback.length > 0 && (
            <ul role="alert" className="grid gap-0.5 px-1 pt-1 text-[12px] text-status-error">
              {attachFeedback.map((line, index) => (
                <li key={index} className="break-words">{line}</li>
              ))}
            </ul>
          )}
          <div className="flex items-end gap-0.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                if (event.target.files?.length) void draft.add(event.target.files)
                event.target.value = ''
              }}
            />
            <IconButton label={desktopCopy("添加附件", "Attach files")} onClick={() => fileInputRef.current?.click()}>
              <Plus />
            </IconButton>
            <input
              ref={textFileInputRef}
              type="file"
              multiple
              hidden
              accept=".txt,.md,.markdown,.json,.csv,.tsv,.log,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.yml,.yaml,.toml,text/plain"
              onChange={(event) => {
                void pickTextFiles(event.target.files)
                event.target.value = ''
              }}
            />
            <IconButton
              label={desktopCopy("添加文本资料（全员可读）", "Attach text files")}
              disabled={readingFiles}
              onClick={() => textFileInputRef.current?.click()}
            >
              <Paperclip />
            </IconButton>
            <IconButton
              label={desktopCopy("提及成员 (@)", "Mention members (@)")}
              onClick={() => {
                setText((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@`)
                requestAnimationFrame(() => textareaRef.current?.focus())
              }}
            >
              <ArkMentionLoopSvg />
            </IconButton>
            {prompts.button}
            <WorkspaceTools
              scope={id}
              recipient={roomRecipient(room, slackDestination ? `Slack ${slackDestination.channel}` : audience)}
              hermesAccount={hermesAccount}
              variant="popover"
              external={Boolean(room.slackChannel || slackDestination || audience)}
              append={(reference) => {
                setReferences((prev) => [...prev, reference])
                focusSoon()
              }}
            />
            <textarea
              {...prompts.textareaProps}
              ref={textareaRef}
              value={text}
              rows={1}
              onChange={(e) => {
                prompts.sync(e.currentTarget)
                setText(e.target.value)
                setMentionCursor(0)
              }}
              onKeyDown={onKeyDown}
              onPaste={(e) => {
                if (e.clipboardData.files.length > 0) {
                  e.preventDefault()
                  void draft.add(e.clipboardData.files)
                }
              }}
              placeholder={
                !room.coordinatorId && room.mode === 'manual'
                  ? desktopCopy("当前为手动派人，输入 @ 成员名点名回复…", "Manual mode: @mention a member to get a reply…")
                  : desktopCopy("发消息，或输入 @ 点名成员…", "Send a message or @mention a member…")
              }
              aria-label={desktopCopy("发消息到 {0}", "Message {0}", [(room.title)])}
              className="block max-h-[200px] min-h-8 flex-1 resize-none bg-transparent px-1.5 py-[5px] text-[14px] leading-[22px] text-ink outline-none placeholder:text-ink-muted"
            />
            {speaker && !canSend ? (
              <button
                type="button"
                onClick={() => stopRoom(id)}
                aria-label={desktopCopy("停止", "Stop")}
                title={desktopCopy("停止", "Stop")}
                className="press-icon grid size-8 shrink-0 place-items-center rounded-full bg-ink text-canvas hover:bg-ink/85"
              >
                <Square className="size-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!canSend}
                aria-label={desktopCopy("发送", "Send")}
                title={desktopCopy("发送（Enter）", "Send (Enter)")}
                className={cn(
                  'press-icon grid size-8 shrink-0 place-items-center rounded-full transition-colors',
                  canSend ? 'bg-accent-600 text-white hover:bg-accent-700' : 'bg-hover text-ink-faint'
                )}
              >
                <ArrowUp className="size-4" strokeWidth={2.25} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
