import { useState } from 'react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import type { ProxySubListView } from '@shared/goxfProxySubs'
import { ProxyPoolSection } from '@/components/settings/ProxyPoolSection'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'

/** v28: proxy pool page as ① 添加 (订阅 | 代理 tabs) → ② 列表 → ③ 使用设置, on a fake bridge. */
const SOURCE: ProxySubListView = {
  autoRefresh: false,
  sources: [
    {
      id: 'sub1',
      name: '东京 | 中转+直连 | 50M',
      kind: 'url',
      updatedAt: new Date(2026, 11, 1, 11, 14).getTime(),
      inPool: ['n2'],
      nodes: [
        { id: 'n1', name: '东京-AMD直连 | 50M', protocol: 'vless', usable: true, insecure: false },
        { id: 'n2', name: '东京-慈云中转 | 50M', protocol: 'vless', usable: true, insecure: false }
      ],
      groups: [{ id: 'g1', name: '节点选择', kind: 'select', nodeIds: ['n1', 'n2'], usable: true, insecure: false }]
    }
  ]
}
const POOL: MuseProxyPoolItemView[] = [
  { id: 'p1', mode: 'socks5h', host: '127.0.0.1', port: 24561, hasPassword: true, assignedAccountIds: [], lastTest: { ok: true, ms: 132 }, sub: { name: '东京-慈云中转 | 50M', protocol: 'vless', source: '东京 | 中转+直连 | 50M', group: false } },
  { id: 'p2', mode: 'socks5', host: '127.0.0.1', port: 7890, hasPassword: false, assignedAccountIds: ['m1', 'c1'], lastTest: { ok: true, ms: 12 } }
]
const KERNEL = { installed: true, version: '1.19.34', pinnedVersion: '1.19.34', asset: { file: 'mihomo.zip', size: 1 }, releasesPage: '', installing: false }

function install(empty: boolean) {
  ;(window as unknown as { electron: unknown }).electron = {
    platform: 'win32',
    muse: { listProxyPool: async () => (empty ? [] : POOL), testProxyPool: async () => ({}) },
    goxfProxySubs: {
      kernelStatus: async () => KERNEL,
      onKernelEvent: () => () => undefined,
      list: async () => (empty ? { autoRefresh: false, sources: [] } : SOURCE),
      poolCurrent: async () => ({}),
      testDelays: async (_s: string, ids: string[]) => Object.fromEntries(ids.map((id) => [id, { ok: true, ms: id === 'n1' ? 270 : 132 }])),
      defaultGet: async () => (empty ? { choice: 'system' } : { choice: 'pool', poolId: 'p1' }),
      defaultSet: async (v: unknown) => v
    }
  }
  const acc = (id: string, platformId: string, displayName: string) => ({ id, platformId, displayName })
  useBotStore.setState({
    accounts: {
      m1: acc('m1', 'meta-muse', 'Muse 账号A'),
      c1: acc('c1', 'dot', 'ChatGPT 1'),
      g1: acc('g1', 'grok', 'Grok'),
      h1: acc('h1', 'hark', 'Hark')
    }
  } as never)
  usePrefsStore.setState({ proxyAssignPlatforms: ['meta-muse', 'dot'], proxyPerProxyLimit: 3 } as never)
}

function Page({ empty }: { empty: boolean }) {
  const [pool, setPool] = useState(empty ? [] : POOL)
  return (
    <div className="w-[820px]">
      <ProxyPoolSection
        active
        credentialRevision={0}
        museAccountCount={0}
        botsByAccountId={new Map()}
        defaultImportTab={empty ? 'list' : 'sub'}
        activity={{ busy: false, setBusy: () => undefined, setHint: () => undefined, setError: () => undefined }}
        proxyPool={{ pool, accountProxies: {}, setPool, refresh: async () => undefined, invalidate: () => undefined, clear: () => undefined, assignMuseProxies: async () => undefined }}
      />
    </div>
  )
}

export function V28ProxyPoolStepsMock() {
  install(false)
  return <Page empty={false} />
}

export function V28ProxyPoolEmptyMock() {
  install(true)
  return <Page empty />
}
