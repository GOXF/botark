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
 *   sentExcludes      per fake account, texts its first message must not contain (e.g. the middle of a long relay)
 *   sentLastIncludes / sentLastExcludes  the same for the last message it got (e.g. no 静默 line once @'d)
 *   capped     "作者→botId" for posts whose @ the 每人每小时 limit held back, in order
 *   blocked    "作者→botId" for posts whose @ the 可交给 list blocked (#102), in order
 *   courtesy   names of the members whose replies were folded as courtesy lines (#98), in order
 *   sentFiles  per fake account, file names attached to the last message it got (#83 群文件)
 *   fileNotes  the 群文件 system lines (fileNote notices), in order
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
  for (const [account, texts] of Object.entries(expect.sentExcludes ?? {})) {
    const first = sent.find((s) => s.accountId === account)?.text ?? ''
    for (const t of texts) if (first.includes(t)) problems.push(`${account} 收到的第一条不该含「${t}」`)
  }
  for (const [key, want] of [['sentLastIncludes', true], ['sentLastExcludes', false]]) {
    for (const [account, texts] of Object.entries(expect[key] ?? {})) {
      const last = sent.findLast((s) => s.accountId === account)?.text ?? ''
      for (const t of texts) if (last.includes(t) !== want) problems.push(`${account} 收到的最后一条${want ? '应' : '不该'}含「${t}」`)
    }
  }
  if (expect.blocked) {
    const got = messages.filter((m) => m.handoffBlocked?.length).map((m) => `${m.author}→${m.handoffBlocked.join('+')}`)
    if (JSON.stringify(got) !== JSON.stringify(expect.blocked)) problems.push(`挡下的交接应为 ${expect.blocked.join('、') || '（无）'}，实际 ${got.join('、') || '（无）'}`)
  }
  if (expect.capped) {
    const got = messages.filter((m) => m.handoffCapped?.length).map((m) => `${m.author}→${m.handoffCapped.map((c) => c.botId).join('+')}`)
    if (JSON.stringify(got) !== JSON.stringify(expect.capped)) problems.push(`到上限没送的交接应为 ${expect.capped.join('、') || '（无）'}，实际 ${got.join('、') || '（无）'}`)
  }
  if (expect.courtesy) {
    const got = messages.filter((m) => m.courtesy).map((m) => m.author)
    if (JSON.stringify(got) !== JSON.stringify(expect.courtesy)) problems.push(`客套行应为 ${expect.courtesy.join('、') || '（无）'}，实际 ${got.join('、') || '（无）'}`)
  }
  for (const [account, names] of Object.entries(expect.sentFiles ?? {})) {
    const got = sent.findLast((s) => s.accountId === account)?.files ?? []
    if (JSON.stringify(got) !== JSON.stringify(names)) problems.push(`${account} 收到的附件应为 ${names.join('、') || '（无）'}，实际 ${got.join('、') || '（无）'}`)
  }
  if (expect.fileNotes) {
    const got = messages.filter((m) => m.notice && m.fileNote).map((m) => m.text)
    if (JSON.stringify(got) !== JSON.stringify(expect.fileNotes)) problems.push(`群文件系统行应为 ${expect.fileNotes.join(' / ') || '（无）'}，实际 ${got.join(' / ') || '（无）'}`)
  }
  if (expect.members) {
    const got = (room?.members ?? []).map((m) => m.name)
    if (JSON.stringify(got) !== JSON.stringify(expect.members)) problems.push(`群成员应为 ${expect.members.join('、')}，实际 ${got.join('、')}`)
  }
  return problems
}
