import { useState } from 'react'
import type { PublicGatewayRequest, PublicGatewayStateView } from '@shared/publicGateway'
import { PublicGatewaySettingsPanel } from '@/components/settings/PublicGatewaySettingsPanel'

/** m122w-real：二期写完后用真面板 + 假 bridge 截图核对（ngrok 已连通、调度连接器与 MCP 控制在线）。 */
type W = { electron?: Record<string, unknown> }

const base = 'https://glad-otter-quietly.ngrok-free.dev'
const state: PublicGatewayStateView = {
  address: { mode: 'ngrok', ngrokTokenSet: true, secretsPersisted: true },
  gateway: { running: true, publicBase: base, mode: 'ngrok', mounts: ['/control', '/mcp'] },
  ngrokBinary: 'C:\\Users\\goxf\\AppData\\Roaming\\BotArk\\bin\\ngrok.exe',
  usage: { month: '2026-12', requests: 1284, bytesIn: 46 * 1024 * 1024 },
  entries: {
    dispatch: { running: true, allowedCount: 2, url: `${base}/mcp/q8Zf3hK1mN0pR7sT2vX9yB4cD6eG5jL8wA1uI3oP0`, bearerUrl: `${base}/mcp`, expiresAt: Date.now() + 14 * 60_000 },
    control: { published: true, available: true, url: `${base}/control/Zt5rX0bQ8nW2mK7cV1pL4sJ9hG3fD6aE0yU2iO8uY1`, bearerUrl: `${base}/control` },
    portal: { published: false, open: 0 }
  },
  test: { ok: true, ms: 320, publicBase: base }
}

export function M122wRealMock() {
  useState(() => {
    const w = window as unknown as W
    w.electron = { ...(w.electron ?? {}), publicGateway: { request: async (_r: PublicGatewayRequest) => state } }
  })
  return <div className="w-[780px] bg-main p-6"><PublicGatewaySettingsPanel /></div>
}
