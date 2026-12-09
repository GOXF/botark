import { afterEach, describe, expect, it, vi } from 'vitest'
import { usePrefsStore } from '@/store/prefsStore'
import { inheritWorkspace, toolProtocolBlock } from './workspaceSources'

afterEach(() => {
  vi.unstubAllGlobals()
  usePrefsStore.getState().setDefaultProjectDir(undefined)
})

describe('workspace source inheritance', () => {
  it('new groups fall back to the default folder; existing groups (handoff) never do', async () => {
    const manage = vi.fn(async () => ({ servers: [], tools: [] }))
    vi.stubGlobal('window', { electron: { workspace: { manage } }, dispatchEvent: () => true })
    usePrefsStore.getState().setDefaultProjectDir('D:\\Projects\\botark')
    await inheritWorkspace('room-new', ['chat:a', 'chat:b'], { useDefault: true })
    expect(manage).toHaveBeenLastCalledWith('room-new', { op: 'inherit', from: ['chat:a', 'chat:b'], fallbackDirectory: 'D:\\Projects\\botark' })
    await inheritWorkspace('room-old', ['room-src'])
    expect(manage).toHaveBeenLastCalledWith('room-old', { op: 'inherit', from: ['room-src'] })
    expect(inheritWorkspace('room-x', [])).toBeUndefined()
  })

  it('is a no-op without the desktop bridge', () => {
    expect(inheritWorkspace('room', ['chat:a'], { useDefault: true })).toBeUndefined()
  })

  it('names a local folder source and marks read-only', () => {
    const block = toolProtocolBlock({
      tools: [{ name: 'list', inputSchema: { type: 'object' } }, { name: 'srv__x', inputSchema: { type: 'object' } }],
      source: { kind: 'local', label: 'D:\\Projects\\botark', readOnly: false, status: 'ready' }
    })
    expect(block).toContain('[TOOL] 工作区 D:\\Projects\\botark\n工具：list\n')
    expect(block).not.toContain('只读')
  })
})
