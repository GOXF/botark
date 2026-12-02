/**
 * GOXF: what a fixture expects of the room once its round ends. Kept apart from the
 * Electron driver so it is unit-tested (goxfFixtureCheck.test.ts).
 *   order      member replies in this order (names; notices and the person left out)
 *   includes   each text appears in some message
 *   excludes   no message contains it
 *   final      the round ended on a [FINAL]
 *   sentTo     how many messages each fake account got
 *   routedTo   the auto room picked this member for the last human message (null = no pick)
 *   routeReasons  「谁来答」 steps on the last human message, as reason codes in order (roomCoordinator.ts)
 *   sentIncludes  per fake account, texts its first message must contain (e.g. the 总控 prompt)
 *   members    the room's member names afterwards (e.g. the 总控 joined)
 *   sentLastIncludes / sentLastExcludes  per fake account, texts its latest message must / must not contain
 *   sentAllInclude  texts every message sent this far (to any fake account) must contain (e.g. the 群公告)
 *   routedLines  (checked on the page by goxf-fixture.mjs) the 「由 @X 回答」 lines shown, in order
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
  if (expect.routedTo !== undefined) {
    const human = messages.findLast((m) => !m.authorBotId && m.author === 'User')
    const got = human?.routes?.[0]?.name ?? human?.routedTo?.name ?? null
    if (got !== expect.routedTo) problems.push(`应分给 ${expect.routedTo ?? '（不分配）'}，实际 ${got ?? '（不分配）'}`)
  }
  if (expect.routeReasons) {
    const human = messages.findLast((m) => !m.authorBotId && m.author === 'User')
    const got = (human?.routes ?? []).map((r) => r.reason)
    if (JSON.stringify(got) !== JSON.stringify(expect.routeReasons)) problems.push(`分派原因应为 ${expect.routeReasons.join(' → ') || '（无）'}，实际 ${got.join(' → ') || '（无）'}`)
  }
  for (const [account, texts] of Object.entries(expect.sentIncludes ?? {})) {
    const first = sent.find((s) => s.accountId === account)?.text ?? ''
    for (const t of texts) if (!first.includes(t)) problems.push(`${account} 收到的第一条应含「${t}」`)
  }
  for (const [account, texts] of Object.entries(expect.sentLastIncludes ?? {})) {
    const last = sent.findLast((s) => s.accountId === account)?.text ?? ''
    for (const t of texts) if (!last.includes(t)) problems.push(`${account} 收到的最近一条应含「${t}」`)
  }
  for (const [account, texts] of Object.entries(expect.sentLastExcludes ?? {})) {
    const last = sent.findLast((s) => s.accountId === account)?.text ?? ''
    for (const t of texts) if (last.includes(t)) problems.push(`${account} 收到的最近一条不该含「${t}」`)
  }
  for (const t of expect.sentAllInclude ?? []) {
    const missing = sent.filter((s) => !s.text.includes(t)).map((s) => s.accountId)
    if (!sent.length) problems.push(`没有发出任何消息，无法核对「${t}」`)
    else if (missing.length) problems.push(`${[...new Set(missing)].join('、')} 收到的消息缺「${t}」`)
  }
  if (expect.members) {
    const got = (room?.members ?? []).map((m) => m.name)
    if (JSON.stringify(got) !== JSON.stringify(expect.members)) problems.push(`群成员应为 ${expect.members.join('、')}，实际 ${got.join('、')}`)
  }
  return problems
}
