import { useEffect, useState } from 'react'
import { Select, type SelectOption } from '@/components/ui/Select'
import { ArkPromptSparkSvg } from '@/components/ui/ArkGlyphs'

/** v39：工作台「快速下达任务」接收方改用设计规范的 Select（分组 Bot / 群聊，50+ 项、长名字）。 */
const NAMES = ['悟天Muse', 'Muse · Muse', 'Mail邮箱系统', '志彬Muse', '整站Rust重构', '自动化总控', '设置', '54genome-scorer', 'fulsome_smile.3b', 'GitHub分组', '密码器', '工作流', 'DeskBox', '总控', '模型员', '发版员', 'Hark', '知识库员', '商品']
const SECTIONS: Array<[string, number]> = [['置顶', 2], ['Muse 组', 4], ['GitHub分组', 6], ['工作流', 5], ['一个特别特别长的分组名用来看标题截断', 3], ['测试账号', 32]]
let n = 0
const OPTIONS: SelectOption[] = [
  ...SECTIONS.flatMap(([group, count]) => Array.from({ length: count }, () => {
    const i = n++
    return { value: `bot:${i}`, label: NAMES[i] ?? `测试账号 ${i + 1} · 一个特别特别长的名字用来看截断效果`, group }
  })),
  ...['发版协作群', '安卓第二批验收', '线路周报'].map((title, i) => ({ value: `room:${i}`, label: title, group: '群聊' }))
]

export function V39CanvasBriefPickerMock() {
  const [value, setValue] = useState('bot:2')
  useEffect(() => {
    const t = setTimeout(() => {
      document.querySelector('[data-mock-open] button')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    }, 200)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="h-[520px] w-[760px] rounded-2xl bg-main p-5">
      <section className="rounded-2xl border border-line bg-surface p-3.5 shadow-soft">
        <div className="flex flex-wrap items-center gap-2" data-mock-open>
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <ArkPromptSparkSvg className="size-4 text-accent-600" />
            快速下达任务
          </span>
          <Select value={value} onValueChange={setValue} options={OPTIONS} variant="pill" size="xs" align="end"
            aria-label="选择接收方" className="ml-auto max-w-[220px]" menuClassName="w-64" />
        </div>
        <div className="mt-2.5 h-16 rounded-xl border border-line bg-sunken/30 px-3 py-2 text-[13px] text-ink-faint">想让 Bot 帮你做什么？</div>
      </section>
    </div>
  )
}
