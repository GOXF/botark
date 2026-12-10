/**
 * GOXF #78 资料来源（GX-022）renderer helpers:
 *   - the scope id of a single chat's workspace (`chat:<botId>`);
 *   - the `[TOOL]` protocol block, added only when the scope has file tools (unbound = no prompt, no tokens);
 *   - new groups / handoffs inherit their source (or the default project folder).
 * The prompt names the source only by its label (a folder, or 「SSH：host:/root」): never a user name or secret.
 */
import type { WorkspaceTool, WorkspaceView } from '@shared/workspace'
import { getBridge } from '@/lib/bridge'
import { usePrefsStore } from '@/store/prefsStore'

export const chatScope = (botId: string) => `chat:${botId}`
export const WORKSPACE_SYNC_EVENT = 'botark:workspace-updated'

export function publishWorkspaceView(scope: string, state: WorkspaceView): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return
  window.dispatchEvent(new CustomEvent(WORKSPACE_SYNC_EVENT, { detail: { scope, state } }))
}

/** The `[TOOL]` block for a member, or '' when the scope offers no tools. */
export function toolProtocolBlock(workspace: Pick<WorkspaceView, 'tools' | 'source'> | undefined): string {
  if (!workspace?.tools.length) return ''
  const source = workspace.source
  const line = source
    ? `\n\n[TOOL] 工作区 ${source.label}${source.readOnly ? '（只读）' : ''}\n工具：${workspace.tools.filter((t) => !t.name.includes('__')).map((t) => t.name).join(' · ')}`
    : ''
  return (
    line +
    '\n\nTo request one workspace tool, reply with [TOOL] followed by JSON {"name":"…","args":{…}}. A person approves each call. ' +
    'Use paths relative to the workspace directory and use "." for the workspace root (never "/workspace" or "~/workspace"). Available tools: ' +
    JSON.stringify(workspace.tools.map((t: WorkspaceTool) => ({ name: t.name, description: t.description, schema: t.inputSchema })))
  )
}

/**
 * A new group (or a handoff target) takes the first bound source among `from`; a NEW group falls
 * back to the default project folder (an existing group never does: 旧群不动). A scope that is
 * already bound is left alone; failures never block the caller. Returns undefined (synchronously)
 * when there is nothing to do, so callers only wait when a bind may really happen.
 */
export function inheritWorkspace(target: string, from: string[] = [], { useDefault = false } = {}): Promise<void> | undefined {
  const workspace = getBridge()?.workspace
  if (!workspace) return undefined
  const fallback = useDefault ? usePrefsStore.getState().defaultProjectDir : undefined
  if (!from.length && !fallback) return undefined
  return workspace.manage(target, {
    op: 'inherit',
    ...(from.length ? { from } : {}),
    ...(fallback ? { fallbackDirectory: fallback } : {})
  }).then((view) => publishWorkspaceView(target, view), (error: unknown) => {
    console.warn('[workspace] inherit failed', error instanceof Error ? error.message : String(error))
  })
}
