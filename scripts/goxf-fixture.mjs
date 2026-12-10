#!/usr/bin/env node
/**
 * GOXF acceptance runs on a scripted fake platform (idea from OpenMausBot's fake engine;
 * our own code). Starts the built app in Electron with a throwaway profile, seeds bots on the
 * fake platform, plays a group chat from scripts/fixture/<name>.json, checks the transcript
 * and saves screenshots. Never touches a real BotArk or its data folder.
 *
 *   node scripts/goxf-fixture.mjs <name…|all> [--no-build] [--out <dir>]
 *
 * Fixture extras: config (updateRoomConfig, e.g. {"workflow":"relay"}); a round's stopAfterMs
 * roomPatch (fields merged into the new room, e.g. {"handoffAllow":{"bot-a":["bot-b"]}});
 * expect.chainLines (#103): the 「本轮 N 棒」 lines under user messages, in order.
 * workspaceDir (#78): { "<file>": "<text>" } written to a throwaway folder that becomes the
 * 默认项目目录 (prefs.defaultProjectDir); the driver waits for the new room to bind it, can open the
 * group's 「工作区」 tab (openWorkspaceTab) and checks expect.workspacePanelIncludes on the 「资料」 list.
 * A round's beforeShot is a page expression run right before its screenshot (e.g. open a dialog).
 * (press 停止 that long after sending) and settleMs (wait before checking, for late replies).
 *
 * Linux without a display: run it under `xvfb-run -a`. Exit 0 = every fixture passed.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { connect, sleep, waitFor } from './fixture/cdp.mjs'
import { checkRoom } from './fixture/check.mjs'

const root = resolve(import.meta.dirname, '..')
const fixtureDir = join(root, 'scripts/fixture')
const args = process.argv.slice(2)
let out = resolve(root, 'work/fixture')
let build = true
const names = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = resolve(args[++i])
  else if (args[i] === '--no-build') build = false
  else names.push(args[i])
}
const all = readdirSync(fixtureDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()
const picked = !names.length || names.includes('all') ? all : names
for (const n of picked) if (!all.includes(n)) { console.error(`没有这个剧本：${n}（有：${all.join('、')}）`); process.exit(2) }
mkdirSync(out, { recursive: true })

if (build) {
  const res = spawnSync('npx', ['electron-vite', 'build'], { cwd: root, stdio: 'inherit' })
  if (res.status !== 0) process.exit(res.status ?? 1)
}

function seed(fixture) {
  const accounts = Object.fromEntries(fixture.bots.map((b) => [b.account, {
    id: b.account, platformId: fixture.script.platform ?? 'meta-muse', displayName: b.name, handle: b.account, status: 'online'
  }]))
  const bots = fixture.bots.map((b, i) => ({
    id: b.id, name: b.name, platformId: fixture.script.platform ?? 'meta-muse', emoji: '🤖', accountIds: [b.account],
    activeAccountId: b.account, groupId: null, pinned: false, unread: 0, createdAt: i + 1, ...(b.extra ?? {})
  }))
  const workspace = { state: { groups: [], accounts, bots, messages: {}, selectedBotId: null, infoPanelOpen: false, collapsedGroups: {} }, version: 0 }
  return `(() => {
    if (sessionStorage.getItem('fixture-seeded')) return
    sessionStorage.setItem('fixture-seeded', '1')
    localStorage.clear()
    localStorage.setItem('BOTHUB_E2E', '1')
    localStorage.setItem('bothub.onboarding.seen.v2', '1')
    localStorage.setItem('BOTARK_FAKE_SCRIPT', ${JSON.stringify(JSON.stringify(fixture.script))})
    localStorage.setItem('bothub-prefs-v1', ${JSON.stringify(JSON.stringify({ state: { locale: 'zh', theme: 'light', ...(fixture.prefs ?? {}) }, version: 0 }))})
    localStorage.setItem('bothub-workspace-v1', ${JSON.stringify(JSON.stringify(workspace))})
  })()`
}

const idle = (roomId) => `(() => { const s = window.__bothub.rooms.getState(); return !s.speakers[${JSON.stringify(roomId)}] && !s.turnProgress[${JSON.stringify(roomId)}] })()`
const snapshot = (roomId) => `(() => {
  const room = window.__bothub.rooms.getState().rooms.find((r) => r.id === ${JSON.stringify(roomId)})
  const fake = window.__bothub.adapterRegistry.get(${JSON.stringify('meta-muse')})
  return { room, error: window.__bothub.rooms.getState().errors[${JSON.stringify(roomId)}], sent: fake.sent ?? [] }
})()`

async function runFixture(name) {
  const fixture = JSON.parse(readFileSync(join(fixtureDir, `${name}.json`), 'utf8'))
  const profile = mkdtempSync(join(tmpdir(), 'botark-fixture-'))
  // GOXF #78: a throwaway project folder as the default project folder.
  const projectDir = fixture.workspaceDir ? realpathSync(mkdtempSync(join(tmpdir(), 'botark-fixture-project-'))) : undefined
  if (projectDir) {
    for (const [file, text] of Object.entries(fixture.workspaceDir)) writeFileSync(join(projectDir, file), text)
    fixture.prefs = { ...(fixture.prefs ?? {}), defaultProjectDir: projectDir }
  }
  const require = createRequire(import.meta.url)
  const { ELECTRON_RUN_AS_NODE: _drop, ...env } = process.env
  const child = spawn(require('electron'), ['.', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-sandbox'], {
    cwd: root, env: { ...env, TZ: env.TZ ?? 'Asia/Shanghai', BOTARK_FIXTURE: '1' }, stdio: ['ignore', 'ignore', 'pipe']
  })
  let stderr = ''
  child.stderr.on('data', (b) => { stderr = (stderr + String(b)).slice(-3000) })
  let cdp
  const problems = []
  try {
    const portFile = join(profile, 'DevToolsActivePort')
    const port = await waitFor(async () => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0], 30_000, 'Electron 启动')
    const target = await waitFor(async () => {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())
      // The update/notice overlay (#52) is a second file:// page (?noticeOverlay=1); IPC only answers the main window.
      return list.find((t) => t.type === 'page' && t.url.startsWith('file://') && !t.url.includes('noticeOverlay'))
    }, 30_000, '主窗口')
    cdp = await connect(target.webSocketDebuggerUrl)
    await cdp.send('Runtime.enable')
    await cdp.send('Page.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: seed(fixture) })
    await cdp.send('Page.navigate', { url: pathToFileURL(join(root, 'out/renderer/index.html')).href + '?e2e=1' })
    await waitFor(() => cdp.evaluate(`Boolean(window.__bothub?.roomActions)`), 30_000, '界面加载')
    const roomId = await cdp.evaluate(`(() => {
      const b = window.__bothub
      const room = b.roomActions.addRoom(${JSON.stringify(fixture.title)}, ${JSON.stringify(fixture.roomBots ?? fixture.bots.map((x) => x.id))}, ${JSON.stringify(fixture.mode ?? 'auto')}, ${fixture.limit ?? 6})
      ${fixture.config ? `b.roomActions.updateRoomConfig(room.id, ${JSON.stringify(fixture.config)})` : ''}
      ${fixture.roomPatch ? `b.rooms.setState((s) => ({ rooms: s.rooms.map((r) => r.id === room.id ? { ...r, ...${JSON.stringify(fixture.roomPatch)} } : r) }))` : ''}
      b.panes.setState({ view: 'collab' })
      b.store.setState({ selectedBotId: room.id })
      return room.id
    })()`)
    if (projectDir) {
      await waitFor(() => cdp.evaluate(`window.electron.workspace.manage(${JSON.stringify(roomId)}, { op: 'status' }).then((v) => v.source?.label === ${JSON.stringify(projectDir)})`), 15_000, '新群绑定默认项目目录')
    }
    if (fixture.openWorkspaceTab) {
      await cdp.evaluate(`window.__bothub.store.setState({ infoPanelOpen: true })`)
      await waitFor(() => cdp.evaluate(`(() => {
        const tab = [...document.querySelectorAll('[role=radio], [role=tab], button')].find((e) => e.textContent.trim() === '工作区')
        if (!tab) return false
        tab.click()
        return Boolean(document.querySelector('[data-testid=source-card]'))
      })()`), 15_000, '打开「工作区」页')
    }
    let lastHuman
    for (const [i, round] of fixture.rounds.entries()) {
      if (round.say && round.stopAfterMs !== undefined) {
        // GOXF #82: send without waiting, then press 停止 part-way.
        lastHuman = await cdp.evaluate(`(() => {
          const id = 'post-fixture-${i}'
          void window.__bothub.roomActions.submitBrief(${JSON.stringify(roomId)}, ${JSON.stringify(round.say)}, { messageId: id })
          return id
        })()`)
        await sleep(round.stopAfterMs)
        await cdp.evaluate(`window.__bothub.roomActions.stopRoom(${JSON.stringify(roomId)})`)
      } else if (round.say) {
        lastHuman = await cdp.evaluate(`(async () => {
          const id = 'post-fixture-${i}'
          await window.__bothub.roomActions.submitBrief(${JSON.stringify(roomId)}, ${JSON.stringify(round.say)}, { messageId: id })
          return id
        })()`)
      } else if (round.retry) {
        const ok = await cdp.evaluate(`window.__bothub.roomActions.retryRoomMember(${JSON.stringify(roomId)}, { messageId: ${JSON.stringify(lastHuman)}, botId: ${JSON.stringify(round.retry)} })`)
        if (!ok) problems.push(`第 ${i + 1} 步：再发一次没有找到要重试的成员`)
        await sleep(200)
      }
      await waitFor(() => cdp.evaluate(idle(roomId)), round.timeoutMs ?? 30_000, `第 ${i + 1} 步结束`)
      await sleep(round.settleMs ?? 400)
      const { room, error, sent } = await cdp.evaluate(snapshot(roomId))
      const found = checkRoom(round.expect ?? {}, room, sent)
      if (round.expect?.errorIncludes && !(error ?? '').includes(round.expect.errorIncludes)) found.push(`错误条应含「${round.expect.errorIncludes}」，实际「${error ?? ''}」`)
      if (round.expect?.routedLines !== undefined) {
        const lines = await cdp.evaluate(`[...document.querySelectorAll('[data-testid=room-routed]')].map((e) => e.textContent.trim())`)
        if (JSON.stringify(lines) !== JSON.stringify(round.expect.routedLines)) found.push(`「由谁回答」行应为 ${JSON.stringify(round.expect.routedLines)}，实际 ${JSON.stringify(lines)}`)
      }
      if (round.expect?.chainLines !== undefined) {
        const lines = await cdp.evaluate(`[...document.querySelectorAll('[data-testid=room-chain-done]')].map((e) => e.textContent.trim())`)
        if (JSON.stringify(lines) !== JSON.stringify(round.expect.chainLines)) found.push(`「本轮 N 棒」行应为 ${JSON.stringify(round.expect.chainLines)}，实际 ${JSON.stringify(lines)}`)
      }
      if (round.expect?.workspacePanelIncludes) {
        const listed = await waitFor(async () => {
          const text = await cdp.evaluate(`document.querySelector('[data-testid=source-browser]')?.textContent ?? ''`)
          return round.expect.workspacePanelIncludes.every((t) => text.includes(t)) ? text : false
        }, 10_000, '「资料」列表').catch(() => '')
        for (const t of round.expect.workspacePanelIncludes) if (!listed.includes(t)) found.push(`「资料」列表应含「${t}」`)
      }
      problems.push(...found.map((p) => `第 ${i + 1} 步：${p}`))
      if (round.beforeShot) {
        // A page expression run just before the screenshot (e.g. open a dialog to look at it).
        await cdp.evaluate(round.beforeShot)
        await sleep(600)
      }
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(out, `${name}-${i + 1}.png`), Buffer.from(shot.data, 'base64'))
      writeFileSync(join(out, `${name}-${i + 1}.json`), JSON.stringify({ messages: room?.messages?.map((m) => ({ author: m.author, text: m.text, notice: m.notice, failures: m.failures, routedTo: m.routedTo, routes: m.routes, handoffBlocked: m.handoffBlocked, handoffCapped: m.handoffCapped })), error, sent }, null, 2))
    }
    if (cdp.exceptions.length) problems.push(`页面报错：${cdp.exceptions.slice(0, 3).join(' | ')}`)
  } catch (error) {
    problems.push(error.message)
    if (stderr) problems.push(`Electron stderr 末尾：${stderr.slice(-800)}`)
  } finally {
    try { cdp?.close() } catch {}
    child.kill('SIGTERM')
    await Promise.race([new Promise((r) => child.once('exit', r)), sleep(3000)])
    if (child.exitCode === null) child.kill('SIGKILL')
    rmSync(profile, { recursive: true, force: true })
    if (projectDir) rmSync(projectDir, { recursive: true, force: true })
  }
  return problems
}

let failed = 0
for (const name of picked) {
  const problems = await runFixture(name)
  if (problems.length) { failed++; console.log(`✗ ${name}\n  ${problems.join('\n  ')}`) }
  else console.log(`✓ ${name}`)
}
console.log(`${picked.length - failed}/${picked.length} 通过，截图与记录在 ${out}`)
process.exit(failed ? 1 : 0)
