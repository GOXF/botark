import type { ReactNode } from 'react'
import { ApiForm, CliForm } from '@/components/external/ExternalForms'
import { ConfirmBody } from '@/components/external/ExternalConfirmHost'
import { ExternalPlatformRows } from '@/components/external/ExternalConnectStep'
import { API_DEFAULTS, CLI_DEFAULTS } from '@/components/external/externalForm'
import { Button } from '@/components/ui/Button'

/** v33b：PR #56 真实组件截图（非效果图）——添加 Bot 的外部成员两行、两张表单、首次运行确认。 */
function Panel({ title, children, width }: { title: string; children: ReactNode; width: number }) {
  return (
    <div className="flex flex-col gap-2" style={{ width }}>
      <div className="px-1 text-[13px] font-semibold text-ink">{title}</div>
      <div className="flex flex-col rounded-2xl border-[0.5px] border-line-strong bg-main p-4 shadow-dialog">{children}</div>
    </div>
  )
}

export function V33bExternalRealMock() {
  return (
    <div className="flex w-[1300px] items-start gap-5">
      <div className="flex flex-col gap-5">
        <Panel title="① 平台列表末尾（真实组件）" width={360}>
          <ExternalPlatformRows available onPick={() => undefined} />
        </Panel>
        <Panel title="④ 首次运行确认（弹窗内容）" width={360}>
          <ConfirmBody
            name="Claude CLI"
            config={{ kind: 'cli', name: 'Claude CLI', command: 'claude', args: ['-p', '{prompt}', '--output-format', 'text'], input: 'arg', cwd: '', timeoutMs: 300_000 }}
          />
          <div className="flex items-center justify-end gap-2 pt-3">
            <Button variant="ghost" size="sm">拒绝</Button>
            <Button variant="secondary" size="sm">编辑命令</Button>
            <Button variant="primary" size="sm">允许运行</Button>
          </div>
        </Panel>
      </div>
      <Panel title="② 外部 API" width={420}>
        <ApiForm
          initial={{ ...API_DEFAULTS, name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', apiKey: 'sk-xxxxxxxxxxxxxxxx' }}
          status={{ note: '连接成功：OK' }}
          onSubmit={() => undefined}
          onTest={() => undefined}
        />
      </Panel>
      <Panel title="③ 本地命令" width={420}>
        <CliForm
          initial={{ ...CLI_DEFAULTS, name: 'Claude CLI', command: 'claude', args: ['-p', '{prompt}', '--output-format', 'text'] }}
          status={{ error: 'Windows 的 .cmd/.bat 会经 cmd 解析，不安全：请填 node.exe 等可执行文件，脚本路径放进参数' }}
          onSubmit={() => undefined}
          onTest={() => undefined}
        />
      </Panel>
    </div>
  )
}
