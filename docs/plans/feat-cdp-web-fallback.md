> 基线：goxf/portable `ce363a3`（2026-12-06）。来源：参考项目 BytePioneer-AI/codex-host（LGPL-3.0，v0.36.0，2026-12-06 分析，服务器 ref show codex-host），只借思路、不搬代码。
> 接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动加 `npm run design:check`，并先出效果图（skills/ui-mock），用户说「开工」才写。
> 负责：Hark/本对话 · 预计 2026-12-09 15:00 北京（第 1 步：生成文件的下载链接）。

# CDP 网页补充取数：接口拿不到的从官方网页取

## 背景
CodexHost 用 CDP 往官方客户端注入界面、读状态。BotArk 已在登录流程的 webview 里跑脚本（`main/*/\*Login.ts` 的 `executeJavaScript`），所以对各 Bot 官方网页做同样的事可行（用户 2026-12-06 11:32 北京确认方向）。

## 用在哪（只做补充，不做主路）
1. **生成文件的下载链接**：接口只返回文字、网页上却有文件/图片的平台，在该账号的分区 webview 里打开对应会话，读出文件链接，下载到本地后登记到群文件 / 单聊消息的 media。
2. **官方网页里加「发到 BotArk」按钮**（店铺栏 webview）：把当前回复或文件送进指定单聊或群。
3. **状态补读**：额度、会话标题等接口不给的信息。

## 规则
- 每个平台一个小模块：选择器集中放、带版本号；读不到就安静失败并记日志（perf.log 同目录 cdp.log），**不影响主路**。
- 只读页面，不替用户点击发送；webview 无 node、沙箱、只放行该平台域名。
- 风控：频率限制（同一账号每分钟 ≤ N 次），失败退避；不在用户正在看的窗口里操作（离屏 webview）。
- 用测试账号验证，测前先问用户；不碰用户自己的 BotArk / BotArkData。

## 先做哪个平台
先列出「接口拿不到文件」的平台清单（读各 adapter 和 `roomAttachments.ts` 注释），挑 1 个做样板，再推广。

## 验收
- 单测：选择器失效时安静失败；频率限制。
- 真机：样板平台生成一个文件，BotArk 里出现可点开的文件卡片。

---

## 进度与交接（2026-12-09，第 1 步）

### 「接口拿不到文件」的平台清单（读 adapter / main 客户端得出，未真机）
`roomAttachments.ts` 的注释讲的是「各平台**收**哪些附件」（发出方向）；回复里**带不带**文件要看各 adapter 和 main 客户端，结论如下。

| 平台 | 回复里的文件，接口给不给 | 有官方网页 + 账号分区登录 | 适合网页补取吗 |
|---|---|---|---|
| Hark | 给：artifacts、附件、截图（harkClient `extractHarkArtifactsFromRaw` / `downloadHarkArtifact`）。**缺口**：Bot 在工作区写了文件、正文里只写文件名或 `/workspace/…` 路径而没有交付时，接口这条消息没有 artifacts（推断，待真机核对网页上是否有文件卡） | 有：app.hark.com，`partitionForAccount` 分区 | **是，选作样板** |
| Gemini | 不给：`geminiClient` 只读 `part.text`，出图模型回复里的 `inlineData` 被丢掉 | 没有：API key 直连 generateContent | 否。接口其实给了，改解析即可（另开 fix） |
| Antigravity | 不给：只发文字；`GENERATE_IMAGE` 步骤只解析成工具名 | 没有：OAuth 接口，无官方聊天网页 | 否（另查步骤里是否带图片数据） |
| Hermes | 只给回复里内联的 `data:` 图片；网关上的文件路径拿不到 | 没有：自建网关 | 否 |
| DS Bot | 不给：回复不带 media（客户端只上传图片） | 没有平台账号分区（自建 DSH Web / Relay） | 否（DSH Web 是本机网页，以后可再看） |
| 外部成员 | 只文字 | — | 不适用 |
| Grok Bot | 给：grokatt/grokstore 链接（群聊轮次带原始引用，靠 mediaSource 取） | — | 不需要 |
| Muse | 给：`sandbox://workspace/…` 经 previewWorkspaceFile 取 | — | 不需要 |
| Dot | 给：attachments + files/library + `files/download` | — | 不需要 |
| Cue | 给：attachments / files / media / artifacts / contents | 有：cue.im | 暂不需要（第二候选：核对「任务里的所有文件」是否比接口多） |

**样板选 Hark**：① 用户主要用 Hark（GX-007），价值最大；② 群文件方案（#83）里的例子就是「Hark 做了 HTML，下一位拿不到」；③ 已有账号分区、登录、代理（`applyProxyToPartition`）和会话 id，离屏网页直接复用，最好落地。

### 本轮做了什么（第 1 步，无新界面）
- 主进程框架 `src/main/cdp/`：
  - `cdpTypes.ts` 平台模块接口：`selectorsVersion`、`pageHosts`、`fileHosts`、`pageUrl`、只读 `scanScript`、`pick`。
  - `cdpGuard.ts` 风控：同一账号每分钟 ≤ 2 次（`cdp-settings.json` 的 perMinute 可调 1–5）；失败指数退避 2 分钟起、翻倍、最长 60 分钟，成功清零；域名放行只认 https + 名单主机（`.hark.com` 匹配子域）。
  - `cdpCore.ts` 主流程（依赖全注入，可单测）：开关 → 有模块 → 接口没给文件且判定「该有文件」→ 同一消息只取一次 → 风控 → 同时只开一个离屏网页（排队上限 4，多的跳过）→ 等回复区出现（20 秒，每秒看一次）→ 挑链接（按回复里的文件名优先，最多 5 个）→ 下载（≤ 25 MB，最终地址也要在 fileHosts）→ 存盘登记。任何一步失败都返回状态、写 cdp.log，从不抛错。
  - `cdpElectron.ts` Electron 部分：show:false 窗口，用该账号分区；sandbox、无 node、contextIsolation、无 webview 标签、静音；禁弹窗、禁下载（只拦这个窗口的）、只许跳到 pageHosts；**不改分区会话上的 webRequest / 权限处理**（主路在用，Electron 每事件只能一个处理器）。文件存 `<数据目录>/cdp-files/<16 位 hash>-<名字>`，消息里写 `cdpfile://…`，渲染层经 `goxfCdp.readFile` 读（只认这个目录、防路径穿越）。
  - `cdpLog.ts` 写 `<BotArkData>/cdp.log`（和 perf.log 同目录，256 KB 轮转）；只记平台、选择器版本、消息 id 前缀、状态、主机名，不记正文和带签名的地址。
  - `platforms/hark.ts` 样板：选择器集中在 `HARK_CDP_SELECTORS`（版本 `hark-web/2026-12-09.1-draft`），页面脚本只 `querySelectorAll` + 读属性，按回复开头一段认出是哪条回复。**选择器和会话地址 `/chat/{id}` 是草稿，未对真网页核对**，对不上只会安静失败。
- 触发判定 `src/shared/cdpFallback.ts` `replyExpectsFile`：回复（去掉代码块后）**提到文件**（常见扩展名的文件名，或 `/workspace/`、`sandbox:/`、`/mnt/data/` 路径）**并且是交付**（已生成 / 做好了 / 已保存 / 附件 / 下载 / 请查收 / attached / saved / here's the … 等，或直接给了工作区路径）。另外要求：接口一个文件都没给、平台有模块、有会话 id、回复 10 分钟内的新消息（翻历史不触发）；先等 20 秒（Hark 的 artifacts 可能晚到），再看一次仍然没有才去取。
- 渲染层 `src/renderer/src/services/cdpFallback.ts`：单聊在 `adapterBridge` 收到回复后、群聊在成员回复入群后调用；取到的文件写进这条消息的 `media`（群消息同时写 `mediaSource`），所以单聊文件卡和群文件（#83）直接显示。`MediaPreview.fetchPlatformMediaBytes` 认 `cdpfile://`。
- **开关默认关**（最安全：选择器未核对、要测试账号）。本轮没有界面，打开方式：环境变量 `BOTARK_CDP_FALLBACK=1`，或数据目录下 `cdp-settings.json` 写 `{"enabled": true}`。关着时主进程直接返回 disabled，不开网页。
- 单测：`src/main/cdp/cdpGuard.test.ts`（频率限制、退避、域名放行）、`src/main/cdp/cdpCore.test.ts`（假平台 + 假页面：选择器失效安静失败并退避、脚本抛错、开网页失败、文件链接不在名单被丢、网页地址不在名单不开、限量、去重、频率限制、坏请求不抛）、`src/main/cdp/platforms/hark.test.ts`（脚本只读、假页面上认出对的回复和链接、挑选规则、地址校验）、`src/shared/cdpFallback.test.ts`（判定）、`src/renderer/src/services/cdpFallback.test.ts`（触发条件）。

### 真机要做的（要测试账号，测前先问用户）
1. 测试包单独目录，`cdp-settings.json` 写 `{"enabled": true}`；用 Hark **测试账号**登录。
2. 在网页上看一次：会话地址格式、回复容器和文件链接的真实 DOM（DevTools 在测试包里），改 `HARK_CDP_SELECTORS` 并升版本。
3. 让 Hark 生成一个文件、只在正文里写文件名（接口不带 artifacts 的情形），等约 20 秒，看单聊里是否出现可点开的文件卡；群里同样跑一次，看群文件里是否出现。
4. 看 `BotArkData\cdp.log`：每次一行 ok / empty / fail，带选择器版本；确认没打开别的域名、没有弹窗、Hark 网页上没有多出任何操作。

### 待定（要用户定）
1. ~~文件下载主机只放行 `*.hark.com`~~ 已定（用户 2026-12-09 14:05「放行」）：加入常见 S3 / CloudFront / GCS / R2 / Azure Blob，仍限 https、仍只取页面读到的链接。
2. `blob:` 链接（网页里现生成的文件）本轮不取；要取得在页面里读成 base64（仍只读），要不要做。
3. 群里补到的文件是晚到的：如果已经交给下一位，不会再补发给他，只出现在群文件里。要不要补发一条交接。
4. 开关界面（设置里一个开关）放第 2 步还是现在就出效果图。
5. `cdp-files` 目录暂不清理，要不要设上限（例如 200 MB，按最旧删）。
6. 离屏打开 Hark 网页时网页自身脚本会运行（可能算一次「在线」或标已读）：用户 2026-12-09 14:05 表示「能接受」。

### PR 正文（草稿）
> **GX-021 网页补充取数（CDP）· 第 1 步：生成文件的下载链接**（#85）
>
> 接口没给文件、回复却说做好了文件时，在该账号分区的离屏网页里只读地找文件链接，下载后登记进这条消息的 media，单聊文件卡和群文件（#83）直接显示。样板平台 Hark。**默认关**（`BOTARK_CDP_FALLBACK=1` 或 `cdp-settings.json` 打开），本轮无界面。
>
> - 框架：`src/main/cdp/`（平台模块带版本号的集中选择器、风控每账号每分钟 ≤ 2 次 + 失败退避、只放行平台域名、sandbox 无 node 离屏窗口、cdp.log），失败一律安静，不影响主路。
> - 触发：`replyExpectsFile`（提到文件 + 交付用语或工作区路径，去掉代码块），接口没给文件、10 分钟内新回复、先等 20 秒。
> - 平台清单与选择理由见本文件「进度与交接」。
> - 未真机：Hark 网页的会话地址和选择器是草稿，需测试账号核对。
> - 门槛（2026-12-09 云电脑）：`npm run typecheck` 0；`npx vitest run` 0（245 文件过 1 跳过，1858 测试过）；`npx electron-vite build` 0；`npm run design:check` OK；`npm run fixture -- all` 20/20。
