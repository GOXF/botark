export function checkRoom(
  expect: { order?: string[]; includes?: string[]; excludes?: string[]; final?: boolean; sentTo?: Record<string, number>; routedTo?: string | null },
  room: { finalId?: string; messages: Array<{ author: string; text: string; notice?: boolean; authorBotId?: string; failures?: Array<{ error: string }>; routedTo?: { name: string } }> } | undefined,
  sent: Array<{ accountId: string; text: string }>
): string[]
