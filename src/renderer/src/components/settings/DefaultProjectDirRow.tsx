import { useState } from 'react'
import { FolderOpen, HardDrive } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { getBridge } from '@/lib/bridge'
import { desktopCopy, useDesktopLocale } from '@/lib/desktopCopy'
import { usePrefsStore } from '@/store/prefsStore'

/** GOXF #78 设置 → 通用「默认项目目录」: new groups bind it; a group can change or unbind it. */
export function DefaultProjectDirRow() {
  useDesktopLocale()
  const dir = usePrefsStore((s) => s.defaultProjectDir)
  const setDir = usePrefsStore((s) => s.setDefaultProjectDir)
  const [error, setError] = useState('')
  const files = getBridge()?.workspace?.files
  const pick = async () => {
    if (!files) return
    setError('')
    try {
      const res = await files('__global__', { op: 'pickDirectory' })
      if (res.picked) setDir(res.picked)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3.5" data-testid="default-project-dir">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-ink">{desktopCopy('默认项目目录', 'Default project folder')}</p>
          <p className="text-[12px] text-ink-muted">
            {desktopCopy('新建群自动绑定这个目录；可空，群里可改、可解绑', 'New groups bind this folder; optional, each group can change or unbind it')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button size="sm" disabled={!files} onClick={() => void pick()}>
            <FolderOpen />
            {dir ? desktopCopy('更换', 'Change') : desktopCopy('选择', 'Choose')}
          </Button>
          {dir && (
            <Button size="sm" variant="ghost" onClick={() => setDir(undefined)}>
              {desktopCopy('清除', 'Clear')}
            </Button>
          )}
        </div>
      </div>
      {dir && (
        <div className="flex items-center gap-2 rounded-lg bg-sunken px-2.5 py-1.5 dark:bg-main">
          <HardDrive className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
          <span className="truncate font-mono text-[12px] text-ink" title={dir}>{dir}</span>
        </div>
      )}
      <p className="text-[12px] text-ink-muted">
        {desktopCopy('从单聊拉群、交给其他群组时，沿用来源的目录。旧群不动。', 'Groups started from a chat, and handoffs to another group, keep the source’s folder. Existing groups are unchanged.')}
      </p>
      {error && <p className="text-[12px] text-status-error-ink">{error}</p>}
    </div>
  )
}
