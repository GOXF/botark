import { useState } from 'react'
import type { MuseProxyPoolItemView } from '@shared/ipc'
import { ProxyPoolSection } from '@/components/settings/ProxyPoolSection'
import { ProxyAccountAssign, type AssignAccountRow } from '@/components/settings/ProxyAccountAssign'
import { ProxyRemoveConfirm } from '@/components/settings/ProxyRemoveConfirm'
import { useBotStore } from '@/store/botStore'
import { usePrefsStore } from '@/store/prefsStore'

/** v29: 分配给账号 at real scale — 52 accounts, long and repeated names, one proxy carrying 41. */
const HARK = ['整站Rust重构', '悟天Muse', '54genome-scorer', '店铺线', 'fulsome_smile.3b', '订单线', '底座线', '系统线', '79-frowns.dogwood', '工作流', '可处理GPT', 'Hark 2', '慈云服务器', 'xia chen', '清理电脑专用', '客服2', '模型员', '客服', 'Hark 7', 'Hark 8', 'hark爸爸', 'GitHub分组', '售后', '违规', '设置', '商品', '品退', '评价', '知识库员', '发版员', '总控', '自动化总控', '前端总控', '微信群发']
const MUSE = ['视频生成和剪辑', '微信Muse', 'Muse', 'Muse', 'Muse', 'Muse', 'Muse', 'Muse']
const OTHER: Array<[string, string]> = [['grok', 'Grok 搜索'], ['grok', '长文改写'], ['dot', 'ChatGPT 1'], ['dot', 'ChatGPT 2'], ['hermes', 'Hermes'], ['cue', 'Manus 调研'], ['antigravity', 'Antigravity'], ['ds-bot', 'DS Bot'], ['hark', 'Hark 草稿'], ['hark', '翻译']]

const accounts: Record<string, { id: string; platformId: string; displayName: string }> = {}
const bots: Array<{ id: string; name: string; accountIds: string[] }> = []
const add = (platformId: string, name: string, acct: string) => {
  const id = `${platformId}-${Object.keys(accounts).length}`
  accounts[id] = { id, platformId, displayName: acct }
  bots.push({ id: `b-${id}`, name, accountIds: [id] })
  return id
}
const harkIds = HARK.map((n) => add('hark', n, n))
const museIds = MUSE.map((n, i) => add('meta-muse', n, n === 'Muse' ? `a${i}***@gmail.com` : n))
OTHER.forEach(([p, n]) => add(p, n, n))

const POOL: MuseProxyPoolItemView[] = [
  { id: 'p1', mode: 'socks5h', host: '127.0.0.1', port: 24561, hasPassword: true, assignedAccountIds: [...harkIds, ...museIds.slice(0, 7)], lastTest: { ok: true, ms: 518 }, sub: { name: '东京-慈云中转 | 50M', protocol: 'vless', source: '东京 | 中转+直连 | 50M', group: false } },
  { id: 'p2', mode: 'socks5', host: '127.0.0.1', port: 7890, hasPassword: false, assignedAccountIds: [], lastTest: { ok: true, ms: 12 } }
]
const KERNEL = { installed: true, version: '1.19.34', pinnedVersion: '1.19.34', asset: { file: 'mihomo.zip', size: 1 }, releasesPage: '', installing: false }

function install() {
  ;(window as unknown as { electron: unknown }).electron = {
    platform: 'win32',
    muse: {
      listProxyPool: async () => POOL,
      testProxyPool: async () => ({}),
      getProxy: async (id: string) => ({ mode: id.startsWith('dot') ? 'direct' : 'system', hasPassword: false }),
      setProxy: async (_id: string, c: { mode: string }) => ({ mode: c.mode, hasPassword: false })
    },
    goxfProxySubs: {
      kernelStatus: async () => KERNEL,
      onKernelEvent: () => () => undefined,
      list: async () => ({ autoRefresh: false, sources: [] }),
      poolCurrent: async () => ({}),
      defaultGet: async () => ({ choice: 'system' }),
      defaultSet: async (v: unknown) => v
    }
  }
  useBotStore.setState({ accounts, bots } as never)
  usePrefsStore.setState({ proxyAssignPlatforms: ['hark', 'meta-muse'], proxyPerProxyLimit: 0 } as never)
}

/** Whole page as a user lands on it: groups folded, pool row shows a count. */
export function V29ProxyAssignPageMock() {
  install()
  const [pool, setPool] = useState(POOL)
  return (
    <div className="w-[860px]">
      <ProxyPoolSection
        active
        credentialRevision={0}
        museAccountCount={0}
        botsByAccountId={new Map()}
        defaultImportTab="list"
        activity={{ busy: false, setBusy: () => undefined, setHint: () => undefined, setError: () => undefined }}
        proxyPool={{ pool, accountProxies: {}, setPool, refresh: async () => undefined, invalidate: () => undefined, clear: () => undefined, assignMuseProxies: async () => undefined }}
      />
    </div>
  )
}

/** Meta Muse opened, two twins ticked, rule unfolded with its warning. */
export function V29ProxyAssignOpenMock() {
  install()
  const rows: AssignAccountRow[] = Object.values(accounts).map((a, i) => ({
    id: a.id,
    platformId: a.platformId as AssignAccountRow['platformId'],
    title: bots[i]!.name,
    detail: bots[i]!.name === 'Muse' ? a.displayName : undefined,
    current: a.id === museIds[1] ? 'p2' : POOL[0]!.assignedAccountIds.includes(a.id) ? 'p1' : a.platformId === 'dot' ? 'direct' : 'default'
  }))
  return (
    <div className="w-[860px]">
      <ProxyAccountAssign
        pool={POOL}
        rows={rows}
        defaultLabel="系统代理"
        busy={false}
        filterPoolId={undefined}
        onFilterPoolId={() => undefined}
        onChange={async () => []}
        onAutoAssign={async () => undefined}
        initialTab="meta-muse"
        initialPicked={[museIds[3]!, museIds[4]!]}
        initialChanged={{ [museIds[1]!]: { from: 'p1' } }}
      />
    </div>
  )
}

/** Removing a proxy 41 accounts use: asks where they go. */
export function V29ProxyRemoveConfirmMock() {
  install()
  return (
    <div className="w-[860px] overflow-hidden rounded-2xl border border-line bg-surface">
      <ProxyRemoveConfirm item={POOL[0]!} pool={POOL} defaultLabel="系统代理" onCancel={() => undefined} onRemoved={() => undefined} onError={() => undefined} />
    </div>
  )
}
