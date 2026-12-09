import type { AttachmentMeta, PlatformId } from '@adapters/types'
import { attachmentLabel, sendableAttachments } from './roomAttachments'

/**
 * GOXF 接力交接打包（PR #80，借鉴 CodexHost 的非对称截断，只借思路）：
 * 上一棒的回复怎么交给下一棒。结论、交付清单通常在结尾，所以长回复留「开头 + 结尾」，
 * 不再只给前 600 字。
 * - ≤ RELAY_INLINE_FULL 字：全文内联。
 * - 更长且下一棒的平台能收 .md 附件：全文打成 relay-hop-N.md，内联开头 + 结尾。
 * - 更长且收不了附件：内联开头 RELAY_HEAD 字 + 中间省略说明 + 结尾 RELAY_TAIL_CUT 字。
 */
export const RELAY_INLINE_FULL = 1500
export const RELAY_HEAD = 300
export const RELAY_TAIL_ATTACHED = 600
export const RELAY_TAIL_CUT = 900

export type RelayMode = 'full' | 'attached' | 'cut'

export interface RelayMaterial {
  mode: RelayMode
  /** 写进提示词的那段。 */
  inline: string
  attachments: AttachmentMeta[]
  /** 原文字数（按字符）。 */
  total: number
  /** 内联时中间省略的字数（full 为 0）。 */
  omitted: number
}

const chars = (text: string) => [...text]

function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** 按字符取开头 head 字和结尾 tail 字，中间放一行省略说明。 */
export function headTail(text: string, head: number, tail: number): { text: string; omitted: number } {
  const all = chars(text)
  if (all.length <= head + tail) return { text, omitted: 0 }
  const omitted = all.length - head - tail
  return {
    text: `${all.slice(0, head).join('')}\n\n……（中间省略 ${omitted} 字）……\n\n${all.slice(-tail).join('')}`,
    omitted
  }
}

export function relayMaterial(text: string, hop: number, platform: PlatformId, id = `relay-hop-${hop}`): RelayMaterial {
  const total = chars(text).length
  if (total <= RELAY_INLINE_FULL) return { mode: 'full', inline: text, attachments: [], total, omitted: 0 }
  const data = base64Utf8(text)
  const file: AttachmentMeta = {
    id, name: `relay-hop-${hop}.md`, mimeType: 'text/markdown', size: Math.ceil((data.length * 3) / 4), dataBase64: data
  }
  if (sendableAttachments(platform, [file]).length) {
    const cut = headTail(text, RELAY_HEAD, RELAY_TAIL_ATTACHED)
    return { mode: 'attached', inline: cut.text, attachments: [file], total, omitted: cut.omitted }
  }
  const cut = headTail(text, RELAY_HEAD, RELAY_TAIL_CUT)
  return { mode: 'cut', inline: cut.text, attachments: [], total, omitted: cut.omitted }
}

/** 提示词里「上一棒交来了什么」那段。 */
export function relayFromLine(name: string, material: Pick<RelayMaterial, 'mode' | 'inline' | 'total' | 'omitted' | 'attachments'>): string {
  switch (material.mode) {
    case 'full':
      return `@${name} 把任务接力给你，他的回复：\n${material.inline}`
    case 'attached': {
      const file = material.attachments[0]
      return `@${name} 把任务接力给你，他的回复共 ${material.total} 字，全文见附件${file ? ` ${attachmentLabel(file)}` : ''}；这里先给开头和结尾：\n${material.inline}`
    }
    case 'cut':
      return `@${name} 把任务接力给你，他的回复共 ${material.total} 字，这里只有开头和结尾（中间省略 ${material.omitted} 字；缺的部分需要时请他补充）：\n${material.inline}`
  }
}

/** 气泡下一行的说明；全文内联时没有。 */
export function relayNote(fromName: string, material: Pick<RelayMaterial, 'mode' | 'total' | 'attachments'>): string | undefined {
  const length = material.total.toLocaleString('en-US')
  if (material.mode === 'attached') return `@${fromName} 回复 ${length} 字，全文已作附件 ${material.attachments[0]?.name ?? ''} 发出`.trim()
  if (material.mode === 'cut') return `@${fromName} 回复 ${length} 字，只收到开头和结尾`
  return undefined
}
