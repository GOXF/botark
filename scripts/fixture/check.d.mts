export function checkRoom(
  expect: {
    order?: string[]; includes?: string[]; excludes?: string[]; final?: boolean; sentTo?: Record<string, number>; routedTo?: string | null
    routeReasons?: string[]; sentIncludes?: Record<string, string[]>; members?: string[]
    sentExcludes?: Record<string, string[]>; sentLastIncludes?: Record<string, string[]>; sentLastExcludes?: Record<string, string[]>; courtesy?: string[]; blocked?: string[]; capped?: string[]
  },
  room: {
    finalId?: string
    members?: Array<{ name: string }>
    messages: Array<{ author: string; text: string; notice?: boolean; courtesy?: boolean; handoffBlocked?: string[]; handoffCapped?: Array<{ botId: string }>; authorBotId?: string; failures?: Array<{ error: string }>; routedTo?: { name: string }; routes?: Array<{ name: string; reason: string }> }>
  } | undefined,
  sent: Array<{ accountId: string; text: string }>
): string[]
