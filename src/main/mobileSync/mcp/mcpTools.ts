/** GOXF #96: the MCP tools BotArk offers (tools/list). Login, account switching, canvas and cloud browser are out of reach. */

export interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

export function toolText(payload: unknown, isError = false): ToolResult {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return { content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) }
}

const botId = { type: 'string', description: 'list_bots 返回的 botId' }

export const MCP_TOOLS = [
  {
    name: 'list_bots',
    description: '列出 BotArk 电脑端的所有 Bot（botId、名字、平台、分组、当前会话）。',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'list_sessions',
    description: '列出一个 Bot 的历史会话（最新在前，最多 20 个），可按标题搜索。',
    inputSchema: { type: 'object', properties: { botId, query: { type: 'string' } }, required: ['botId'] }
  },
  {
    name: 'read_messages',
    description: '读一个 Bot 最近的消息（默认当前会话 20 条，最多 50 条）；给 sessionId 读历史会话。',
    inputSchema: {
      type: 'object',
      properties: { botId, sessionId: { type: 'string' }, limit: { type: 'number', minimum: 1, maximum: 50 } },
      required: ['botId']
    }
  },
  {
    name: 'send_message',
    description: '以用户身份给 Bot 发一条消息（需要电脑端给「可发消息」权限；可能要用户在手机或电脑上点允许）。回复用 read_messages 读。',
    inputSchema: { type: 'object', properties: { botId, text: { type: 'string' } }, required: ['botId', 'text'] }
  },
  {
    name: 'retry_message',
    description: '再发一次某条消息（需要「可发消息」权限）。',
    inputSchema: { type: 'object', properties: { botId, messageId: { type: 'string' } }, required: ['botId', 'messageId'] }
  },
  {
    name: 'recall_message',
    description: '撤回用户发的一条消息（需要「可发消息」权限）。',
    inputSchema: { type: 'object', properties: { botId, messageId: { type: 'string' } }, required: ['botId', 'messageId'] }
  }
] as const
