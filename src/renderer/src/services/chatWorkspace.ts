/**
 * GOXF #78 单聊也挂工作区（GX-022）. A single chat's workspace scope is `chat:<botId>`.
 *   - Bound: the first send of each app session carries the `[TOOL]` protocol (Hark: the workspace
 *     portal instead); later sends skip it to save tokens unless the source or tools change (user
 *     2026-12-09「每次启动只发一次」). A
 *     `[TOOL]` reply is run through the same hub (approval dialog per call) and answered with the
 *     result. Unbound: nothing is added, so no extra tokens.
 *   - Only replies to a send that carried the protocol in this app session are acted on (history
 *     reloads never re-run old tool requests), at most MAX_CHAIN tool calls per message the user typed.
 */
import type { WorkspaceView } from '@shared/workspace'
import { getBridge } from '@/lib/bridge'
import { isToolRequest, requestedTool } from '@/rooms/toolRequests'
import { chatScope, toolProtocolBlock } from './workspaceSources'

const MAX_CHAIN = 8
const PROTOCOL_WINDOW_MS = 30 * 60_000
const MAX_RESULT_CHARS = 60_000

/** botId → when a send last carried the protocol. */
const armed = new Map<string, number>()
/** botId → tool calls since the user last typed. */
const chain = new Map<string, number>()
const handled = new Set<string>()
/** botId → the protocol / portal block already sent this app session. */
const sentBlock = new Map<string, string>()

/** Send the block only when this session has not sent the same one yet. */
function once(botId: string, block: string): string {
  if (!block || sentBlock.get(botId) === block) return ''
  sentBlock.set(botId, block)
  return block
}

export async function chatWorkspaceStatus(botId: string): Promise<WorkspaceView | undefined> {
  const workspace = getBridge()?.workspace
  if (!workspace) return undefined
  try {
    return await workspace.manage(chatScope(botId), { op: 'status' })
  } catch {
    return undefined
  }
}

async function portalBlock(scope: string): Promise<string> {
  const bridge = getBridge()?.workspacePortal
  if (!bridge) return ''
  try {
    const state = await bridge.manage({ op: 'open', scope })
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('botark:workspace-portal-updated', { detail: { scope } }))
    }
    if (!state.running || !state.entryUrl) return ''
    return (
      `\n\n这个对话的资料已挂载为在线文档：${state.entryUrl}\n` +
      '需要查看、搜索或修改资料时，用你的网页抓取工具打开这个地址，按页面上的说明操作即可。'
    )
  } catch {
    return ''
  }
}

/** Whether sends need to ask the hub at all (no bridge = tests / web: never wait). */
export const chatWorkspaceAvailable = () => Boolean(getBridge()?.workspace)

/**
 * What to append to an outgoing single-chat message: '' when the chat has no bound source.
 * `typedByUser` resets the tool-call chain (a tool result sent back does not).
 */
export async function chatPromptSuffix(botId: string, platformId: string, typedByUser = true): Promise<string> {
  if (typedByUser) chain.delete(botId)
  const view = await chatWorkspaceStatus(botId)
  if (!view?.source || !view.tools.length) {
    armed.delete(botId)
    sentBlock.delete(botId)
    return ''
  }
  if (platformId === 'hark') return once(botId, await portalBlock(chatScope(botId)))
  armed.set(botId, Date.now())
  return once(botId, toolProtocolBlock(view))
}

export const TOOL_RESULT_PREFIX = '[TOOL RESULT]'
export const isToolResultText = (text: string) => text.startsWith(TOOL_RESULT_PREFIX)

/**
 * A finished bot reply: when it is a `[TOOL]` request in an armed chat, run it (the hub asks the
 * person to approve) and hand the result to `reply`, which sends it back to the bot.
 */
export function maybeRunChatTool(
  botId: string,
  message: { id: string; role: string; text: string; createdAt: number },
  reply: (text: string) => void,
  onError?: (text: string) => void
): boolean {
  if (message.role !== 'bot' || !isToolRequest(message.text)) return false
  const at = armed.get(botId)
  if (!at || Date.now() - at > PROTOCOL_WINDOW_MS || message.createdAt < at - 5_000) return false
  const key = `${botId}::${message.id}`
  if (handled.has(key)) return false
  handled.add(key)
  if (handled.size > 500) handled.delete(handled.values().next().value as string)
  const count = (chain.get(botId) ?? 0) + 1
  chain.set(botId, count)
  if (count > MAX_CHAIN) {
    onError?.(`已连续执行 ${MAX_CHAIN} 次工具，先停下等你发话。`)
    return true
  }
  void (async () => {
    let name = 'tool'
    let text: string
    try {
      const tool = requestedTool(message.text)
      if (!tool) throw new Error('无效的工具请求')
      name = tool.name
      const workspace = getBridge()?.workspace
      if (!workspace) throw new Error('工作区不可用')
      const result = await workspace.run(chatScope(botId), tool.name, tool.args, '单聊')
      text = result.length > MAX_RESULT_CHARS ? result.slice(0, MAX_RESULT_CHARS) + '\n… (truncated)' : result
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error)
      onError?.(`工具请求失败：${why}`)
      text = `error: ${why}`
    }
    reply(`${TOOL_RESULT_PREFIX} ${name}\n${text}`)
  })()
  return true
}

/** Test hook. */
export function resetChatWorkspaceForTests(): void {
  armed.clear()
  sentBlock.clear()
  chain.clear()
  handled.clear()
}
