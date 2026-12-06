import { MediaPreview } from '@/components/chat/MediaPreview'
import { ToolChips } from '@/components/chat/MessageBubble'
import type { ChatMediaPart, ChatToolCall } from '@/types'

/** v38b：开工后用真组件（MediaPreview / TypedFileCard / ToolChips ）（全屏是挂到 body 的浮层，见 v38）核对 v38 方案 A。 */
const PARTS: ChatMediaPart[] = [
  { kind: 'file', path: 'https://example.com/a/att-monitor.html', name: 'att-monitor.html', mimeType: 'text/html' },
  { kind: 'file', path: 'https://example.com/a/report.pdf', name: '线路周报-2026-12-04.pdf' },
  { kind: 'file', path: 'https://example.com/a/notes.md', name: 'notes.md' },
  { kind: 'file', path: 'https://example.com/a/raw-logs.zip', name: 'raw-logs.zip' },
  { kind: 'file', path: 'https://example.com/a/plan.docx', name: '方案.docx' },
  { kind: 'file', path: 'https://example.com/a/loss.csv', name: '丢包明细.csv' },
  { kind: 'file', path: 'https://example.com/a/budget.xlsx', name: '预算.xlsx' },
  { kind: 'file', path: 'https://example.com/a/tool.exe', name: 'probe-tool.exe' }
]
const TOOLS = [{ id: 't1', name: 'send_file', status: 'done', summary: '发送 att-monitor.html 等 5 个文件' }] as unknown as ChatToolCall[]

export function V38bFileCardsRealMock() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex w-[720px] flex-col items-start rounded-2xl border border-line bg-main p-5">
        <div className="mb-2 self-end rounded-[18px] bg-bubble-user px-3.5 py-2 text-[14px] leading-6 text-canvas">给我html方便我查看</div>
        <ToolChips tools={TOOLS} />
        <div className="max-w-[86%] py-0.5 text-[14px] leading-6 text-ink">
          给你做好了，是 11:40 那轮的完整表，超过 5% 的丢包和尖峰标红。明天 11:40 的 24 小时报告也会附上同样的 HTML。
        </div>
        <div className="mt-2 w-full"><MediaPreview parts={PARTS} /></div>
      </div>
    </div>
  )
}
