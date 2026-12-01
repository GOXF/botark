/**
 * GOXF: what a fixture expects of the room once its round ends. Kept apart from the
 * Electron driver so it is unit-tested (goxfFixtureCheck.test.ts).
 *   order      member replies in this order (names; notices and the person left out)
 *   includes   each text appears in some message
 *   excludes   no message contains it
 *   final      the round ended on a [FINAL]
 *   sentTo     how many messages each fake account got
 */
export function checkRoom(expect, room, sent) {
  const problems = []
  const messages = room?.messages ?? []
  const replies = messages.filter((m) => !m.notice && m.authorBotId).map((m) => m.author)
  if (expect.order && JSON.stringify(replies) !== JSON.stringify(expect.order)) {
    problems.push(`回复顺序应为 ${expect.order.join(' → ')}，实际 ${replies.join(' → ') || '（无）'}`)
  }
  const all = messages.map((m) => `${m.text}\n${(m.failures ?? []).map((f) => f.error).join('\n')}`).join('\n')
  for (const text of expect.includes ?? []) if (!all.includes(text)) problems.push(`没找到「${text}」`)
  for (const text of expect.excludes ?? []) if (all.includes(text)) problems.push(`不该出现「${text}」`)
  if (expect.final !== undefined && Boolean(room?.finalId) !== expect.final) problems.push(expect.final ? '应以 [FINAL] 收尾' : '不该收尾')
  for (const [account, count] of Object.entries(expect.sentTo ?? {})) {
    const got = sent.filter((s) => s.accountId === account).length
    if (got !== count) problems.push(`${account} 应收到 ${count} 条，实际 ${got} 条`)
  }
  return problems
}
