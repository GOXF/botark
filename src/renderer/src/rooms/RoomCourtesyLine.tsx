import { MessageCircle } from 'lucide-react'
import type { RoomMessage } from './model'

/** GOXF #98：成员只回了客套话，折成一行灰字（效果图 v39-room-courtesy，样式照 #71 RoomMemoryQueryLine）。 */
export function RoomCourtesyLine({ message }: { message: RoomMessage }) {
  return (
    <div className="mx-auto w-full max-w-[780px] pl-11 animate-veil-in">
      <div
        title="只有客套话：没有派人，也不进其他成员的上下文"
        className="flex max-w-full items-center gap-1.5 px-1 py-0.5 text-[12px] text-ink-muted"
      >
        <MessageCircle className="size-3.5 shrink-0" aria-hidden />
        <span className="truncate">{message.author} 回了：{message.text}</span>
        <span className="shrink-0">· 没有派人</span>
      </div>
    </div>
  )
}
