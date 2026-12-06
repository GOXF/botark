/**
 * GOXF 群聊静默回复 + 「谁在忙」提示（纯函数，不依赖 zustand / 适配器）。
 *
 * 静默：没事可说的成员只回 [[NO_REPLY]]；整条只是这个标记 → 不发进群、游标照常前进、不算失败，
 * 只在本轮「谁来答」那行记一句「@X 没有补充」。夹在正文里的标记去掉后照常发。
 * 总控 / 评审 / 接力最后一棒 / 用户直接 @ 的那位 / Hark 不给静默这句（由调用方判断后传 quiet）。
 *
 * 谁在忙：发给成员的提示词加一行「正在忙：@B（回复中）、@C（排队）」，没人忙就不加。
 *
 * 思路参考 BytePioneer-AI/codex-host（LGPL-3.0）的静默回复与活动提示，只借思路，代码为自写。
 */
import type { RoomMember } from './model'

export const QUIET_MARKER = '[[NO_REPLY]]'

/** 半角 [[ ]]、全角【【 】】／［［ ］］混用都认，大小写不论，括号内允许空白。 */
const MARKER = /(?:\[|［|【){2}\s*NO_REPLY\s*(?:\]|］|】){2}/giu

/** 去掉空白后整条只有静默标记（可以重复几次）。 */
export function isQuietReply(text: string): boolean {
  const raw = text.trim()
  if (!raw) return false
  const rest = raw.replace(MARKER, '')
  return rest !== raw && !rest.trim()
}

/** 去掉正文里夹带的静默标记；整条只有标记时返回空串。 */
export function stripQuietMarker(text: string): string {
  const rest = text.replace(MARKER, '')
  if (rest === text) return text
  return rest
    .replace(/[\p{Zs}\t]+(\r?\n)/gu, '$1')
    .replace(/(\r?\n){3,}/g, '\n\n')
    .trim()
}

/** 提示词里的静默说明（只给允许静默的成员）。 */
export const QUIET_LINE =
  `如果你没有实质内容要补充、也不需要做任何事，整条回复只写 ${QUIET_MARKER}（不要写别的字），这条不会发到群里；` +
  '有内容时照常回答，不要带这个标记。'

export interface BusyMember {
  name: string
  state: 'replying' | 'queued'
}

/**
 * 正在忙的成员：回复中的在前，排队的在后；去掉自己、去重（回复中优先）。
 * replying / queued 都按 botId 判断。
 */
export function busyMembers(
  self: Pick<RoomMember, 'botId'>,
  replying: ReadonlyArray<Pick<RoomMember, 'botId' | 'name'>>,
  queued: ReadonlyArray<Pick<RoomMember, 'botId' | 'name'>>
): BusyMember[] {
  const seen = new Set<string>([self.botId])
  const out: BusyMember[] = []
  for (const [list, state] of [[replying, 'replying'], [queued, 'queued']] as const) {
    for (const m of list) {
      if (seen.has(m.botId)) continue
      seen.add(m.botId)
      out.push({ name: m.name, state })
    }
  }
  return out
}

/** 「正在忙」一行；没人忙返回空串（调用方不加这一行）。 */
export function busyLine(busy: ReadonlyArray<BusyMember>): string {
  if (!busy.length) return ''
  const list = busy.map((b) => `@${b.name}（${b.state === 'replying' ? '回复中' : '排队'}）`).join('、')
  return `正在忙：${list}。不要再 @ 正在忙的成员，除非要给他追加新任务。`
}
