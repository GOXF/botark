/**
 * GOXF #98 客套回复：成员回给另一位成员的整条只有「收到」「好的，谢谢」「👍」「我先查一下」这类没有内容的话。
 * 群里折成一行灰字（RoomCourtesyLine），不派人、不进其他成员的上下文。
 *
 * 只认「整条基本就是客套」：去掉 @名字、标点、表情后很短，且全部由词库组成；
 * 「好的，结论是 A」「收到，以下是三点意见」这种后面有内容的不算。
 * 思路来自 Tigerose / Orca 的「禁止客套回信」（2026-12-07 文章分析），代码为自写。
 */

const WORDS = [
  '收到', '好的', '好滴', '好嘞', '好哒', '好', '嗯嗯', '嗯', '谢谢', '谢啦', '感谢', '多谢', '辛苦了', '辛苦',
  '明白', '了解', '知道了', '没问题', '我先看看', '我看看', '我先查一下', '我查一下', '我先看一下', '我看一下',
  '稍后回复', '稍后再回复', '稍等', '马上', '马上看', '你', '您', '大家', '啦', '哈', '的',
  'ok', 'okay', 'got it', 'thanks', 'thank you', 'thx', 'sure', 'on it', 'will do', 'noted', 'roger'
].sort((a, b) => b.length - a.length)

/** 去掉 @名字、标点后剩下超过这个字数，一定不是客套。 */
const BODY_MAX = 12
/** 去掉词库后剩下的字少于这个数才算客套（容一个语气字）。 */
const LEFTOVER_MAX = 2

const strip = (text: string) =>
  text
    .replace(/@[^\s，,。！!？?、：:]+/gu, ' ')
    .replace(/[\p{P}\p{S}\p{Extended_Pictographic}\u200d\ufe0f]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

export function isCourtesyReply(text: string): boolean {
  const raw = text.trim()
  if (!raw || /^\[(?:FINAL|HANDOFF)\]/i.test(raw) || raw.includes('\n')) return false
  const body = strip(raw)
  // 只有表情 / 标点（「👍」「🙏」）也算。
  if (!body) return /[\p{Extended_Pictographic}]/u.test(raw)
  if ([...body.replace(/\s/g, '')].length > BODY_MAX) return false
  let rest = body
  let hit = false
  for (const w of WORDS) {
    if (rest.includes(w)) {
      hit = true
      rest = rest.split(w).join(' ')
    }
  }
  // 「不好」「没收到」是回答，不是客套。
  if (/[不没别未]/u.test(rest)) return false
  return hit && [...rest.replace(/\s+/g, '')].length < LEFTOVER_MAX
}

/** 点名让对方「回一声」「在吗」时，「收到」「在」就是答案，不折。 */
const PING = /(?:在吗|在不在|回一声|回一下|说话|ping\b|are you there)/iu

/**
 * 这条成员回复要不要按客套处理：只看回给另一位成员（不是用户）的；
 * 有总控的群里成员的回复要交回总控，不折；对方只是叫你回一声的也不折。
 */
export function courtesyApplies(opts: { triggerFromBot: boolean; triggerText: string; toCoordinator: boolean }): boolean {
  return opts.triggerFromBot && !opts.toCoordinator && !PING.test(opts.triggerText)
}
