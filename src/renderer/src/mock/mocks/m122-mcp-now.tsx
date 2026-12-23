import { useState } from 'react'
import type { DispatchMcpRequest, DispatchMcpStateView } from '@shared/dispatchMcp'
import { DEFAULT_DISPATCH_CATEGORY_POLICIES } from '@shared/dispatchMcp'
import type { WorkspaceView } from '@shared/workspace'
import { DispatchMcpSettingsPanel } from '@/components/settings/DispatchMcpSettingsPanel'
import { McpSettingsSection } from '@/components/settings/McpSettingsSection'

/**
 * m122（PR #122 方案前的现状盘点）：现有 MCP 设置页真组件截图，假数据 + 假 bridge。
 * 只在 mock 页面里装，App 不引用本文件夹。
 */

type W = { electron?: Record<string, unknown> }

const hubView: WorkspaceView = {
  directory: 'D:/Projects/botark',
  trusted: true,
  persistedCount: 3,
  servers: [
    { name: 'context7', running: true, enabled: true, transport: 'stdio', resolvedTransport: 'stdio', command: 'npx', args: ['-y', '@upstash/context7-mcp'], toolCount: 2, source: 'manual', scope: 'global' },
    { name: 'github', running: true, enabled: true, transport: 'streamable-http', resolvedTransport: 'streamable-http', url: 'https://api.githubcopilot.com/mcp/', headerKeys: ['Authorization'], toolCount: 41, source: 'import', scope: 'global' },
    { name: 'my-notes', running: false, enabled: true, transport: 'sse', url: 'http://127.0.0.1:8080/sse', lastError: 'connect ECONNREFUSED 127.0.0.1:8080', source: 'manual', scope: 'global' }
  ],
  tools: []
}

function hubBridge(): void {
  const w = window as unknown as W
  w.electron = { ...(w.electron ?? {}), workspace: { manage: async () => hubView, run: async () => ({}) } }
}

const agents = [
  { accountId: 'a1', agentId: 'g1', id: 'a1:g1', name: '研究员', description: '', accountLabel: 'goxf@x.com' },
  { accountId: 'a1', agentId: 'g2', id: 'a1:g2', name: '写手', description: '', accountLabel: 'goxf@x.com' },
  { accountId: 'a2', agentId: 'g3', id: 'a2:g3', name: '代码审阅', description: '', accountLabel: 'alt@x.com' }
]

function dispatchState(on: boolean): DispatchMcpStateView {
  return {
    config: { allowedTargets: [{ accountId: 'a1', agentId: 'g1' }, { accountId: 'a1', agentId: 'g2' }], confirmEachTask: true, hasToken: true, tokenCreatedAtMs: Date.now(), categoryPolicies: { ...DEFAULT_DISPATCH_CATEGORY_POLICIES }, tokens: [] },
    runtime: on
      ? { running: true, mcpUrl: 'https://bright-river-ocean-tail.trycloudflare.com/mcp', expiresAt: Date.now() + 25 * 60_000 }
      : { running: false },
    agents,
    ...(on ? { token: 'q8Zf3hK1mN0pR7sT2vX9yB4cD6eG5jL8wA1uI3oP0' } : {})
  }
}

function dispatchBridge(on: boolean): void {
  const w = window as unknown as W
  w.electron = {
    ...(w.electron ?? {}),
    dispatchMcp: { request: async (r: DispatchMcpRequest) => (r.op === 'listAgents' ? { ...dispatchState(on), agents } : dispatchState(on)) }
  }
}

function Frame({ children, width = 820 }: { children: React.ReactNode; width?: number }) {
  return <div className="flex flex-col gap-3 rounded-2xl border border-line bg-main p-6" style={{ width }}>{children}</div>
}

export function M122HubMock() {
  useState(() => hubBridge())
  return <Frame><McpSettingsSection /></Frame>
}

export function M122DispatchOffMock() {
  useState(() => dispatchBridge(false))
  return <Frame><DispatchMcpSettingsPanel /></Frame>
}

export function M122DispatchOnMock() {
  useState(() => dispatchBridge(true))
  return <Frame><DispatchMcpSettingsPanel /></Frame>
}
