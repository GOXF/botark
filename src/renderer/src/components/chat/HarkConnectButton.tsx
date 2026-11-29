import { useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConnectorIcon } from '@/components/ui/ConnectorIcon'
import { connectHarkProvider, isHarkProviderConnected } from '@/lib/harkConnect'
import { useBotStore } from '@/store/botStore'
import { useWidgetActions } from './widgetActions'

const DONE_KEY = 'botark:hark-connected-cards'
const readDone = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) || '[]')
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}
const markDone = (key: string) => {
  try {
    localStorage.setItem(DONE_KEY, JSON.stringify([...readDone().filter((k) => k !== key), key].slice(-300)))
  } catch {
    /* storage full: the card just shows the button again */
  }
}

/**
 * GOXF: a Hark "连接 X" card button. Opens the provider's auth page in a BotArk window; once the
 * page returns to Hark and the provider shows as connected, the card turns into 已连接 and Hark is
 * told to carry on (Hark's web app resumes the agent itself; BotArk has no such call, so it says so).
 */
export function HarkConnectButton({
  botId,
  accountId,
  provider,
  label,
  cardKey
}: {
  botId: string
  accountId: string
  provider: string
  label: string
  cardKey: string
}) {
  const sendMessage = useBotStore((s) => s.sendMessage)
  const actions = useWidgetActions()
  const [state, setState] = useState<'idle' | 'busy' | 'browser' | 'done' | 'retry'>(() => (readDone().includes(cardKey) ? 'done' : 'idle'))
  const name = label.replace(/^(连接|重新连接|Connect)\s*/i, '') || provider

  // A card shown again after the provider was connected elsewhere still reads as done.
  useEffect(() => {
    if (state !== 'idle') return
    let live = true
    void isHarkProviderConnected(accountId, provider).then((ok) => {
      if (live && ok) setState('done')
    })
    return () => {
      live = false
    }
  }, [accountId, provider, state])

  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const run = async (external?: boolean) => {
    abort.current?.abort()
    abort.current = new AbortController()
    setState('busy')
    const res = await connectHarkProvider(accountId, provider, {
      origin: 'chat',
      external,
      signal: abort.current.signal,
      onExternal: () => setState('browser')
    })
    if (abort.current.signal.aborted) return
    if (res === 'connected') {
      setState('done')
      markDone(cardKey)
      const done = `${name} 已连接好了，继续吧。`
      if (actions) actions.send(done)
      else void sendMessage(botId, done)
    } else {
      setState('retry')
    }
  }

  if (state === 'done') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-sunken px-3 py-1 text-[12px] font-medium text-ink-secondary">
        <ConnectorIcon id={provider} name={label} className="size-4 border-0 bg-transparent shadow-none" />
        已连接 {name}
        <Check className="size-3 text-status-online-ink" />
      </span>
    )
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Button
        size="sm"
        disabled={state === 'busy' || state === 'browser'}
        onClick={() => void run()}
        className="border border-line-strong bg-surface hover:bg-hover"
      >
        {state === 'busy' || state === 'browser' ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <ConnectorIcon id={provider} name={label} className="size-4 border-0 bg-transparent shadow-none" />
        )}
        {state === 'busy' ? `正在连接 ${name}…` : state === 'browser' ? `等待浏览器里授权 ${name}…` : label}
      </Button>
      {state === 'browser' && (
        <Button size="sm" variant="ghost" onClick={() => { abort.current?.abort(); setState('idle') }}>
          取消
        </Button>
      )}
      {state === 'retry' && (
        <>
          <span className="text-[12px] text-ink-muted">还没连上。</span>
          <Button size="sm" variant="ghost" onClick={() => void run(true)} className="text-accent-600 hover:text-accent-700">
            改用浏览器打开
          </Button>
        </>
      )}
    </span>
  )
}
