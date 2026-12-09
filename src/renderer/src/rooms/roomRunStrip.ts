/**
 * GOXF #75 群聊暂停 / 继续：输入框上方状态条的文字（效果图 v39-room-pause）。纯函数，便于单测。
 *
 * - 进行中：「成员之间自动来回 N / M 次 · @某某 正在写」；本分支还没有 #69 的「自动来回」计数，
 *   hops 不传时只显示「@某某 正在写」，计数留给 #69 接上。
 * - 已暂停：「已暂停 · 进度已保留 · 下一位 @X」；暂停期间发过消息时换成「已暂停 · 期间你发了 N 条，继续时转告」。
 */
import type { RoomPause } from './roomStore'

export interface RoomRunStrip {
  text: string
  /** Show the 「继续」 button on the strip. */
  resume: boolean
}

const mentionList = (names: string[]) => names.map((n) => `@${n}`).join('、')

/** speaker: the store's speakers[id] (parallel batches join names with 「、」). */
export function roomRunStrip(input: {
  speaker?: string
  paused?: RoomPause
  hops?: { count: number; limit: number }
}): RoomRunStrip | undefined {
  const { speaker, paused, hops } = input
  if (paused) {
    if (paused.queued > 0) return { text: `已暂停 · 期间你发了 ${paused.queued} 条，继续时转告`, resume: true }
    const next = paused.next?.filter(Boolean) ?? []
    return { text: `已暂停 · 进度已保留${next.length ? ` · 下一位 ${mentionList(next)}` : ''}`, resume: true }
  }
  const names = speaker?.split('、').map((n) => n.trim()).filter(Boolean) ?? []
  if (!names.length) return undefined
  const writing = `${mentionList(names)} 正在写`
  return { text: hops ? `成员之间自动来回 ${hops.count} / ${hops.limit} 次 · ${writing}` : writing, resume: false }
}
