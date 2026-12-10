import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HermesAdapter } from '@adapters/hermes/HermesAdapter'
import { adapterRegistry } from '@adapters/registry'
import type { WorkspaceView } from '@shared/workspace'
import type { Bot, BotAccount } from '@/types'
import { useBotStore } from '@/store/botStore'
import { chatPromptSuffix, maybeRunChatTool, resetChatWorkspaceForTests } from './chatWorkspace'
import { toolProtocolBlock } from './workspaceSources'

const unbound: WorkspaceView = { servers: [], tools: [] }
const tools = ['list', 'read', 'search', 'grep'].map((name) => ({ name, description: name, inputSchema: { type: 'object' as const } }))
const sshBound: WorkspaceView = {
  servers: [],
  tools,
  source: { kind: 'ssh', label: 'SSH：10.0.8.21:/srv/app', readOnly: true, status: 'connected', host: '10.0.8.21', port: 22, root: '/srv/app' }
}

function stubWorkspace(view: WorkspaceView, run = vi.fn(async () => 'README.md:1:hello')) {
  const manage = vi.fn(async (_scope: string, req: { op: string }) => (req.op === 'status' ? view : view))
  const portal = vi.fn(async () => ({ scope: 'chat:bot', running: true, entryUrl: 'https://portal.example/?token=t', tools: [] }))
  vi.stubGlobal('window', { electron: { workspace: { manage, run }, workspacePortal: { manage: portal } }, dispatchEvent: () => true })
  return { manage, run, portal }
}

beforeEach(() => resetChatWorkspaceForTests())
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('single chat workspace', () => {
  it('adds nothing while the chat is unbound', async () => {
    const { manage } = stubWorkspace(unbound)
    expect(await chatPromptSuffix('bot', 'hermes')).toBe('')
    expect(manage).toHaveBeenCalledWith('chat:bot', { op: 'status' })
  })

  it('adds the [TOOL] protocol naming only host:/root when bound, and the portal for Hark', async () => {
    stubWorkspace(sshBound)
    const suffix = await chatPromptSuffix('bot', 'hermes')
    expect(suffix).toContain('[TOOL] 工作区 SSH：10.0.8.21:/srv/app（只读）')
    expect(suffix).toContain('工具：list · read · search · grep')
    expect(suffix).toContain('To request one workspace tool')
    expect(suffix).not.toMatch(/write|patch/)
    const hark = await chatPromptSuffix('bot-h', 'hark')
    expect(hark).toContain('https://portal.example/?token=t')
    expect(hark).not.toContain('[TOOL]')
    expect(toolProtocolBlock(unbound)).toBe('')
  })

  it('runs a [TOOL] reply once, only after a send that carried the protocol, and caps the chain', async () => {
    const { run } = stubWorkspace(sshBound)
    const reply = vi.fn()
    const msg = (id: string) => ({ id, role: 'bot', text: '[TOOL] {"name":"grep","args":{"path":".","query":"hello"}}', createdAt: Date.now() })
    expect(maybeRunChatTool('bot', msg('m0'), reply)).toBe(false)
    await chatPromptSuffix('bot', 'hermes')
    expect(maybeRunChatTool('bot', msg('m1'), reply)).toBe(true)
    expect(maybeRunChatTool('bot', msg('m1'), reply)).toBe(false)
    await vi.waitFor(() => expect(reply).toHaveBeenCalledWith('[TOOL RESULT] grep\nREADME.md:1:hello'))
    expect(run).toHaveBeenCalledWith('chat:bot', 'grep', { path: '.', query: 'hello' }, '单聊')
    expect(maybeRunChatTool('bot', { ...msg('old'), createdAt: 1 }, reply)).toBe(false)
    const errors = vi.fn()
    for (let i = 2; i <= 9; i++) maybeRunChatTool('bot', msg('m' + i), reply, errors)
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('已连续执行 8 次工具'))
  })

  it('a bound chat send reaches the platform with the protocol; an unbound one is sent as typed', async () => {
    const bot: Bot = {
      id: 'bot', name: 'Fixture', emoji: '', description: '', platformId: 'hermes', groupId: 'g-work',
      accountIds: ['account'], activeAccountId: 'account', memory: [], notes: '', createdAt: 1, unread: 0
    }
    const account: BotAccount = { id: 'account', platformId: 'hermes', displayName: 'Fixture', handle: '', status: 'online' }
    useBotStore.setState({ bots: [bot], accounts: { [account.id]: account }, messages: {}, replyingTo: {} })
    const adapter = new HermesAdapter()
    vi.spyOn(adapterRegistry, 'has').mockReturnValue(true)
    vi.spyOn(adapterRegistry, 'get').mockReturnValue(adapter)
    const send = vi.spyOn(adapter, 'sendMessage').mockResolvedValue({ messageId: 'srv', acceptedAt: 1 })

    stubWorkspace(unbound)
    await useBotStore.getState().sendMessage('bot', 'plain question')
    expect(send.mock.calls[0]![0].text).toBe('plain question')

    stubWorkspace(sshBound)
    await useBotStore.getState().sendMessage('bot', '项目里 README 写了什么')
    const text = send.mock.calls[1]![0].text
    expect(text.startsWith('项目里 README 写了什么')).toBe(true)
    expect(text).toContain('[TOOL] 工作区 SSH：10.0.8.21:/srv/app（只读）')
    expect(useBotStore.getState().messages['bot']?.at(-1)?.text).toBe('项目里 README 写了什么')
  })
})

describe('single chat workspace protocol once per session', () => {
  it('sends the [TOOL] protocol on the first bound send only, again after the source changes', async () => {
    resetChatWorkspaceForTests()
    stubWorkspace(sshBound)
    expect(await chatPromptSuffix('bot-once', 'hermes')).toContain('[TOOL]')
    expect(await chatPromptSuffix('bot-once', 'hermes')).toBe('')
    stubWorkspace(unbound)
    expect(await chatPromptSuffix('bot-once', 'hermes')).toBe('')
    stubWorkspace(sshBound)
    expect(await chatPromptSuffix('bot-once', 'hermes')).toContain('[TOOL]')
  })
})
