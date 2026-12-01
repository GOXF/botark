/**
 * GOXF fork: IPC for 软件默认代理. Saving re-applies the route of every given
 * account that is on 跟随系统 (accounts with a proxy of their own keep it).
 */
import { ipcMain } from 'electron'
import { GOXF_PROXYSUB_CHANNELS as CH, type GoxfDefaultProxy } from '@shared/goxfProxySubs'
import { parseDefaultProxy, readDefaultProxy, rememberDefaultAccounts, writeDefaultProxy } from './goxfDefaultProxyStore'
import { applyProxyToPartition, listProxyPool, loadProxyConfig } from './muse/accountProxy'
import { rerouteAccount } from './muse/museIpc'

function view(): GoxfDefaultProxy {
  const d = readDefaultProxy()
  return d.choice === 'pool' && d.poolId ? { choice: 'pool', poolId: d.poolId } : { choice: d.choice === 'direct' ? 'direct' : 'system' }
}

async function setDefault(value: unknown, accountIds: unknown): Promise<GoxfDefaultProxy> {
  const next = parseDefaultProxy(value)
  if (next.choice === 'pool' && !(await listProxyPool()).some((p) => p.id === next.poolId)) {
    throw new Error('这条代理已不在代理池里')
  }
  const ids = Array.isArray(accountIds) ? accountIds.filter((id): id is string => typeof id === 'string' && id.length > 0) : []
  writeDefaultProxy(next)
  rememberDefaultAccounts(ids)
  const failed: string[] = []
  for (const id of ids) {
    const own = await loadProxyConfig(id).catch(() => null)
    if (!own || own.mode !== 'system') continue
    try {
      await applyProxyToPartition(id)
    } catch {
      failed.push(id) // partition is blocked; never falls back to direct
    }
    rerouteAccount(id)
  }
  if (failed.length) throw new Error(`已保存，但 ${failed.length} 个账号没切过去（默认代理不可用，这些账号先断网）`)
  return view()
}

export function registerDefaultProxyIpc(): void {
  ipcMain.handle(CH.defaultGet, () => view())
  ipcMain.handle(CH.defaultSet, (_event, value: unknown, accountIds: unknown) => setDefault(value, accountIds))
}
