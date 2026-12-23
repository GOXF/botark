import { join } from 'node:path'
import { app } from 'electron'
import type { PublicAddressMode, PublicAddressTestResult } from '@shared/publicAddress'
import { readJsonFile, writeJsonAtomic } from '../jsonFile'
import { nativeDisplayCopy } from '../nativeDisplayCopy'
import { PublicGateway } from './gateway'
import { newProbeNonce, probePublicBase, startProbeServer, type FetchLike } from './probe'
import { loadPublicAddress, readNgrokAuthtoken, type StoredPublicAddress } from './store'
import { startTunnel, type TunnelHandle, type TunnelOptions } from './tunnels'

/**
 * GOXF #122 二期：全应用共用一个网关。调度连接器、MCP 控制、工作区门户都挂在它下面，
 * 同一个公网地址、同一条隧道。
 */

const USAGE_FILE = 'botark-public-usage.json'

export interface PublicUsage {
  /** YYYY-MM（本机时间）。 */
  month: string
  requests: number
  bytesIn: number
}

let tunnelEnabled = true
let gateway: PublicGateway | null = null
let usage: PublicUsage | null = null
let usageDirty = false
let usageTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
let probeOptions: { fetchImpl?: FetchLike; attempts?: number; delayMs?: number; timeoutMs?: number } = {}

function monthKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function usagePath(): string {
  return join(app.getPath('userData'), USAGE_FILE)
}

export function currentUsage(): PublicUsage {
  const month = monthKey()
  if (!usage) {
    const raw = readJsonFile<Partial<PublicUsage>>(usagePath(), {}, () => true)
    usage = {
      month: typeof raw.month === 'string' ? raw.month : month,
      requests: Number.isFinite(raw.requests) ? Number(raw.requests) : 0,
      bytesIn: Number.isFinite(raw.bytesIn) ? Number(raw.bytesIn) : 0
    }
  }
  if (usage.month !== month) usage = { month, requests: 0, bytesIn: 0 }
  return { ...usage }
}

function countRequest(bytesIn: number): void {
  const u = currentUsage()
  usage = { ...u, requests: u.requests + 1, bytesIn: u.bytesIn + Math.max(0, bytesIn) }
  usageDirty = true
  if (!usageTimer) {
    usageTimer = setTimeout(() => {
      usageTimer = null
      flushUsage()
    }, 5_000)
    usageTimer.unref?.()
  }
}

export function flushUsage(): void {
  if (!usageDirty || !usage) return
  usageDirty = false
  try {
    writeJsonAtomic(usagePath(), usage, 0o600)
  } catch {
    /* 计数失败不影响转发 */
  }
}

export async function tunnelOptionsFor(addr: StoredPublicAddress, localUrl: string): Promise<TunnelOptions> {
  const ngrokAuthtoken = addr.mode === 'ngrok' ? await readNgrokAuthtoken() : undefined
  return {
    mode: addr.mode,
    localUrl,
    ...(ngrokAuthtoken ? { ngrokAuthtoken } : {}),
    ...(addr.ngrokDomain ? { ngrokDomain: addr.ngrokDomain } : {}),
    ...(addr.customBaseUrl ? { customBaseUrl: addr.customBaseUrl } : {}),
    ...(addr.customCommand ? { customCommand: addr.customCommand } : {})
  }
}

/** 当前方式还缺什么；undefined 表示可以开。 */
export async function publicAddressProblem(addr = loadPublicAddress()): Promise<string | undefined> {
  if (!tunnelEnabled) return undefined
  if (addr.mode === 'ngrok' && !(await readNgrokAuthtoken())) {
    return nativeDisplayCopy('还没有填 ngrok authtoken。', 'Add your ngrok authtoken first.')
  }
  if (addr.mode === 'custom' && !addr.customBaseUrl) {
    return nativeDisplayCopy('自定义方式需要先填公网基地址。', 'Enter your public base URL first.')
  }
  return undefined
}

export function modeLabel(mode: PublicAddressMode): { zh: string; en: string } {
  if (mode === 'ngrok') return { zh: '固定 ngrok 地址', en: 'your fixed ngrok address' }
  if (mode === 'custom') return { zh: '你的自定义公网地址', en: 'your custom public address' }
  return { zh: '临时 HTTPS 隧道（trycloudflare.com）', en: 'a temporary HTTPS tunnel (trycloudflare.com)' }
}

export function sharedGateway(): PublicGateway {
  if (!gateway) {
    gateway = new PublicGateway({
      startTunnel: async (localUrl, signal): Promise<TunnelHandle | null> => {
        if (!tunnelEnabled) return null
        const addr = loadPublicAddress()
        const problem = await publicAddressProblem(addr)
        if (problem) throw new Error(problem)
        return startTunnel(await tunnelOptionsFor(addr, localUrl), signal)
      },
      port: () => {
        const addr = loadPublicAddress()
        return tunnelEnabled && addr.mode === 'custom' ? addr.localPort : undefined
      },
      onRequest: ({ bytesIn }) => countRequest(bytesIn),
      onChange: () => {
        for (const cb of listeners) cb()
      }
    })
  }
  return gateway
}

export function onGatewayChange(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/**
 * 连通测试。网关开着就测它；没开就临时起探针服务 + 隧道测完关掉。
 */
export async function testPublicAddress(): Promise<PublicAddressTestResult> {
  const gw = sharedGateway()
  if (gw.isRunning && gw.publicBase) {
    const nonce = newProbeNonce()
    gw.probeNonce = nonce
    try {
      const result = await probePublicBase(gw.publicBase, nonce, probeOptions)
      return { ...result, publicBase: gw.publicBase }
    } finally {
      gw.probeNonce = undefined
    }
  }
  if (!tunnelEnabled) return { ok: false, error: nativeDisplayCopy('测试模式未开隧道。', 'Tunnel disabled in tests.') }
  const addr = loadPublicAddress()
  const problem = await publicAddressProblem(addr)
  if (problem) return { ok: false, error: problem }
  let probe: Awaited<ReturnType<typeof startProbeServer>>
  try {
    probe = await startProbeServer(addr.mode === 'custom' ? addr.localPort ?? 0 : 0)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    return { ok: false, error: /EADDRINUSE/.test(msg) ? nativeDisplayCopy('本地端口 {0} 被占用。', 'Local port {0} is in use.', [addr.localPort ?? '']) : msg }
  }
  let tunnel: TunnelHandle | undefined
  try {
    tunnel = await startTunnel(await tunnelOptionsFor(addr, probe.localUrl))
    const result = await probePublicBase(tunnel.publicBase, probe.nonce, probeOptions)
    return { ...result, publicBase: tunnel.publicBase }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  } finally {
    tunnel?.stop()
    await probe.close()
  }
}

export async function stopSharedGateway(): Promise<void> {
  flushUsage()
  await gateway?.stop(true)
}

/** Test hooks */
export function setSharedGatewayTunnelEnabled(enabled: boolean): void {
  tunnelEnabled = enabled
}

export function sharedGatewayTunnelEnabled(): boolean {
  return tunnelEnabled
}

export function setSharedGatewayProbeOptions(next: typeof probeOptions): void {
  probeOptions = next
}

export async function resetSharedGatewayForTests(): Promise<void> {
  await gateway?.stop(true)
  gateway = null
  usage = null
  usageDirty = false
  listeners.clear()
}
