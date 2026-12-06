/**
 * GOXF 群聊暂停 / 继续（#75）：整条消息只是「暂停」「继续」才当命令，纯规则，不调用模型。
 * 思路参考 w01fb0ss/pibot（Apache-2.0）group-chat-control.ts；代码为自写。
 *
 * - 去掉首尾空白后 ≤30 字；不含问号、@、换行；
 * - 去掉句末语气词和标点后，整句是下面的说法之一。
 * 「怎么暂停？」「@A 继续写」「继续\n写完」都不算命令，照常当普通消息。
 */
export type ChatControl = 'pause' | 'resume'

const MAX = 30
const PAUSE = new Set(['暂停', '先暂停', '暂停一下', '先暂停一下', '停一下', '先停一下', '先停', '等一下', '等等', '先等一下', '稍等', '稍等一下', 'pause', 'hold on', 'hold', 'wait'])
const RESUME = new Set(['继续', '继续吧', '接着做', '接着来', '恢复', '接着', '继续做', '可以继续了', '继续进行', 'resume', 'continue', 'go on', 'carry on'])

export function parseChatControl(input: string): ChatControl | undefined {
  const text = input.trim()
  if (!text || [...text].length > MAX) return undefined
  if (/[?？@＠\n\r]/u.test(text)) return undefined
  const core = text.toLowerCase()
    .replace(/^(?:请|麻烦|好的?|好|ok|okay)[，,\s]*/u, '')
    .replace(/[\s。．.！!，,~～…]+$/u, '')
    .replace(/(?:吧|啊|呀|哈|一下下)$/u, (m) => (m === '吧' ? m : ''))
    .replace(/\s+/g, ' ')
    .trim()
  if (PAUSE.has(core) || PAUSE.has(core.replace(/吧$/u, ''))) return 'pause'
  if (RESUME.has(core) || RESUME.has(core.replace(/吧$/u, ''))) return 'resume'
  return undefined
}
