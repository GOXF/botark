export function checkRoom(
  expect: { order?: string[]; includes?: string[]; excludes?: string[]; final?: boolean; sentTo?: Record<string, number> },
  room: { finalId?: string; messages: Array<{ author: string; text: string; notice?: boolean; authorBotId?: string; failures?: Array<{ error: string }> }> } | undefined,
  sent: Array<{ accountId: string; text: string }>
): string[]
