import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
import type { MobileHostEntry, MobileHostKind } from '@shared/mobileSync'

/** How often the desktop re-scans its network interfaces (e.g. Tailscale installed while running). */
export const HOST_RESCAN_INTERVAL_MS = 30_000

const TAILSCALE_CGNAT = /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./

/**
 * Score one IPv4 address for phone reachability (lower is better) and say how it is reached:
 * 1. Primary LAN Wi-Fi (`en0` / `192.168.*` / `10.*` / `172.16-31.*`) → wifi
 * 2. Tailscale / CGNAT overlay (`100.64.0.0/10`) → tailscale
 * 3. Anything else → other
 */
export function scoreHost(ifName: string, ip: string): { score: number; kind: MobileHostKind } {
  if (ifName === 'en0' || ifName === 'Wi-Fi' || ifName === 'wlan0') return { score: 10, kind: 'wifi' }
  if (ip.startsWith('192.168.')) return { score: 20, kind: 'wifi' }
  if (ip.startsWith('10.')) return { score: 25, kind: 'wifi' }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return { score: 30, kind: 'wifi' }
  if (TAILSCALE_CGNAT.test(ip)) return { score: 35, kind: 'tailscale' }
  return { score: 50, kind: 'other' }
}

/**
 * Rank local IPv4 addresses for phone reachability, each tagged with its kind.
 * Excludes loopback (`127.*`) and link-local (`169.254.*`); falls back to 127.0.0.1.
 */
export function discoverReachableHostEntries(
  ifaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()
): MobileHostEntry[] {
  const scored: Array<MobileHostEntry & { score: number }> = []
  const seen = new Set<string>()

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue
      const ip = entry.address
      if (!ip || seen.has(ip) || ip.startsWith('127.') || ip.startsWith('169.254.')) continue
      seen.add(ip)
      scored.push({ host: ip, ...scoreHost(name, ip) })
    }
  }

  scored.sort((a, b) => a.score - b.score || a.host.localeCompare(b.host))
  if (scored.length === 0) return [{ host: '127.0.0.1', kind: 'other' }]
  return scored.map(({ host, kind }) => ({ host, kind }))
}

export function discoverReachableLanHosts(): string[] {
  return discoverReachableHostEntries().map((e) => e.host)
}

/** True when both lists hold the same addresses with the same kinds (order ignored). */
export function sameHostSet(a: MobileHostEntry[], b: MobileHostEntry[]): boolean {
  if (a.length !== b.length) return false
  const key = (e: MobileHostEntry) => `${e.kind}:${e.host}`
  const left = new Set(a.map(key))
  return b.every((e) => left.has(key(e)))
}
