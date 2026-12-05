/**
 * GOXF 中间态词库（#67）：网页成员生成过程中短暂显示的占位话（「正在思考」「仍在发送中」「Thinking…」），
 * 不能当成员的回复记下来，也不能当成 [FINAL] 结束本轮。
 *
 * 只认「整条基本就是占位话」的情况：去掉 [FINAL]、空白、标点、省略号后很短，且命中词库；
 * 正文里顺带提到「正在思考」的正常回复不受影响。平台适配器自己的 streaming / done 判断优先，这里只做兜底。
 *
 * 思路参考 xxhhwtxx/muse- 的中间态词库，以及 w01fb0ss/pibot（Apache-2.0）组装上下文时跳过 streaming 消息；代码为自写。
 */

const WORDS = [
  '正在思考', '思考中', '努力思考中', '深度思考中', '正在深度思考', '正在检索', '检索中', '正在搜索', '搜索中', '正在联网搜索',
  '正在预热', '仍在发送中', '发送中', '正在生成', '生成中', '正在输入', '输入中', '正在回复', '正在处理', '处理中', '请稍候', '请稍等',
  '正在阅读', '正在分析', '正在查找', '正在连接', '加载中', '正在加载',
  'thinking', 'searching', 'generating', 'working on it', 'loading', 'typing', 'analyzing', 'reading', 'please wait', 'one moment', 'just a moment'
]

/** 去掉占位话后剩下的字少于这个数，才算整条是占位话。 */
const LEFTOVER_MAX = 4
/** 整条超过这个长度，一定不是占位话。 */
const LENGTH_MAX = 40

const strip = (text: string) =>
  text.replace(/^\s*\[FINAL\]\s*/i, '').replace(/[\s\p{P}\p{S}…·]+/gu, ' ').trim().toLowerCase()

export function isTransientReply(text: string): boolean {
  const raw = text.trim()
  if (!raw) return false
  const body = strip(raw)
  // 只有标点 / 省略号（「…」「...」「。。。」）。
  if (!body) return /[.…。·]/u.test(raw)
  if ([...body].length > LENGTH_MAX) return false
  let rest = body
  let hit = false
  for (const w of [...WORDS].sort((a, b) => b.length - a.length)) {
    if (rest.includes(w)) {
      hit = true
      rest = rest.split(w).join(' ')
    }
  }
  return hit && [...rest.replace(/\s+/g, '')].length < LEFTOVER_MAX
}
