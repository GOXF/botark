# 历史流水（只增，2026-11-29 起由 handoff.md 改名而来）

> 当前状态看 handoff/state.md，决定看 handoff/decisions.md；本文件只在查老事时翻。

# BotArk 交接单（2026-11-22 用户提供）

Fork: GOXF/botark；上游: qybaihe/botark（main = 0644b8c）

| 分支 | 状态 | 用途 |
|---|---|---|
| fix/hark-login-sync | 完成，vitest 235 通过，typecheck 通过，未真机验证 | 提 PR 的干净分支，4 个修复 |
| fix/hark-project-autotitle | 已并入上面 | 可删 |
| goxf/portable | 未完成、未测试 | 自用便携版 + 双更新提示，不进 PR |
| main | 等于上游 0644b8c | 没动 |

## 开 PR（用户自己点）
https://github.com/GOXF/botark/pull/new/fix/hark-login-sync ，base = qybaihe/botark main，Create draft pull request，标题和说明见 pr-description.md。

## 本地试用
git clone <GOXF/botark> && cd botark && git checkout fix/hark-login-sync && npm ci && npm run dev
真机检查：邮箱登录过 Turnstile、Google 登录、新建 Bot 粘贴导入后重启仍在线、网页端新建项目切回后出现、新建项目不报错。

## 便携版（goxf/portable）
已写：portable 打包配置、数据放 exe 同目录（goxfPortable.ts）、双更新逻辑（goxfUpdateLogic.ts / goxfUpdater.ts）、更新横幅（GoxfUpdateBanner.tsx）。
2026-11-22 已做：typecheck 通过、vitest 54 文件 251 测试通过、electron-vite build 通过；新增 goxfUpdateLogic.test.ts（16 测）、goxf-portable.yml（仅 GOXF/botark，v*-goxf.* tag → windows 出 portable exe → 发 fork release，--latest=false；手动触发只出 artifact）；release.yml 排除 v*-goxf.* tag 且 prepare 仅 qybaihe/botark 跑；pages.yml 仅 qybaihe/botark。
决定（2026-11-22）：main 保持镜像上游不改；自用版只在 goxf/portable，同步上游 = 把 main 合进 goxf/portable；给上游的 PR 从 main 开分支。
未做：Windows 真机验证便携数据目录和自替换更新。
发版：确认 package.json version + goxfBuild，打 tag v0.12.0-goxf.1 推上去。
手动出包（Windows）：npx electron-vite build && npx electron-builder --config electron-builder.config.cjs --win portable --publish never
触发词：「接着做 botark 便携版」→ 从 goxf/portable 接上。

## 进度（2026-11-22 19:01）
- Draft PR 已开：https://github.com/qybaihe/botark/pull/38
- Dot 跟进已推到 fix/hark-login-sync（22169f3）：查明 cancelDotLogin 只在未存 token 时清分区，非同一 bug；只补 onImported。PR 说明已更新。

## 遗留
- webContentsViewManager.ts 聊天视图仍改写 UA，登录后再遇验证改这里。
- 挂代理时出口 IP 与系统时区不一致未处理。

## 2026-11-22 20:45 zip 便携版
- 用户要的是"解压即用"的 zip（不要求单 exe），并且要一键替换式更新（参照其 harkhubgo 版，细节未知，按标准做法实现）。
- goxfPortable.ts：打包后 BotArk.exe 同目录有 BotArk-Data 文件夹 = zip 便携模式，数据放那里。
- 更新：zip 模式下载最新 v*-goxf.* release 的 *Portable*x64*.zip → 退出后 PowerShell 替换除 BotArk-Data 外的所有文件 → 重启，失败回滚（buildZipReplaceScript）。
- workflow 同时产出 exe 和 zip（输出目录是 release/ 不是 dist/，已修）。
- 已发给用户：BotArk-Portable-0.12.0-goxf.1-win-x64.zip（Linux 交叉打包、未签名、无 rcedit 图标）。
- 本地构建：npx electron-vite build && npx electron-builder --config electron-builder.config.cjs --win dir --x64 --publish never -c.directories.output=/tmp/ebout，再把 win-unpacked 拷成文件夹+BotArk-Data/README.txt 后 zip。
- 注意：别在仓库根目录运行 asar extract-file package.json（会覆盖 package.json）。
- 未验证：Windows 真机运行、zip 自更新脚本。
- 已推送：92ad443（zip 自更新代码）+ d56900d（workflow 产出 zip），远端与本地测试过的树一致。下一步：Windows 真机测；可考虑仿 Orca：有会话在跑时推迟替换。

## Orca (stablyai/orca @15407c88) 可借鉴点（2026-11-23 调研）
1. 会话 cookie 持久化：Electron 不把无过期时间的 session cookie 写盘，重启即登出。Orca 每 30s 把 session cookie 快照成 JSON，启动时先恢复再加载页面（src/main/browser/cookies/session-restore/）。BotArk 登录窗拿到的 cookie 若无 expiry 会同样丢失——优先排查。
2. 自动安装前检查：有在跑的会话就不自动装（updater-install-support.ts canProceedWithInstall / hasInProcessTerminalSessions）。zip 替换脚本前应检查是否有 bot 正在生成回复。
3. 发布就绪检查：提示更新前 HEAD 请求 release 资产，未上传完不提示（updater-release-readiness.ts）。我们 CI 先建 release 再传 zip，存在窗口期。
4. 更新节奏：每天检查一次，失败 1h 起指数退避到 6h；可选“延迟 N 天”，发布时间未知时视为不可装。
5. UA：Cloudflare 需要保留 Electron token，Google 拒绝带其他浏览器标识 —— 与 PR #38 的按 URL 切换 UA 结论一致。

## 2026-11-23 上游同步（已推送 goxf/portable 9f2832b；fork main 快进到上游 fb25d6b）
- 本地 goxf/portable：37e44cc（只留中英语言包 + perf.log）→ 7e823eb 合并 upstream fb25d6b（v0.12.1，#39 #40 #46 #47）→ chore SettingsView。
- 上游 #47 已吸收 PR #38 的大部分 Hark 修复，但 UA 用了它自己的方案；合并时 Hark 文件全取上游，删了我们的 harkUserAgent.ts / harkLogin.test.ts。PR #38 可能需关闭或缩小。
- 与上游差异仅 17 个文件，全是 goxf 专属（便携、更新、perf、workflow、builder 配置）。
- 推送：正在建 fine-grained PAT（仅 GOXF/botark，Contents+Workflows 写，30 天）以便 git push。
- zip：dist/BotArk-Portable-0.12.1-goxf.1-win-x64.zip 151MB，已发给用户。

- 推送方式：shell 加 credentials [{provider: github-goxf-push}] 直接 git push（PAT hark-botark-push，30 天，2026-12-23 到期）。不必再走网页上传。
- 上游 dfcc20a 明确写了 Hark (#38) 并 co-author GOXF：PR #38 已被吸收。

## 2026-11-23 Orca 借鉴已落地（goxf/portable 39de007，goxfBuild=2）
- F12 切换 DevTools（index.ts before-input-event）。
- goxfSessionCookies.ts + goxfSessionCookieLogic.ts(+test)：账号分区的会话 cookie 变更 5s 后用 safeStorage 加密存到 userData/goxf-session-cookies/<分区>.bin；启动时在主窗口前恢复。safeStorage 不可用就不存。
- GoxfUpdateBanner：有 bot 在回复（store.typing）时禁用“更新并重启”。
- goxfUpdateLogic：只认 state=uploaded 的资产；nextCheckDelayMs：成功 24h，失败 1h→2h→4h→6h。
- 未做：“发布 N 天后再装”延迟设置（单人自用，暂不需要）。
- 测试：typecheck 过，vitest 70 文件/340 过。未在 Windows 真机验证。

## 2026-11-23 12:30 goxf.3（goxf/portable fd1d78f）
- Hark 实时状态：observeProject 的会话流把 narration/activeActivity（HarkConversationSyncState.liveStatus）随 projectHistory 一起发给前端，驱动 TypingIndicator；pollReply 改为优先用会话级 narration。
- 输入草稿：goxfComposerDrafts.ts 按 bot 缓存未发出的文字和附件（内存里，重启后不保留），发送后清空。
- 右侧「项目」加刷新按钮（派发 bothub:hark-projects 事件）。
- 参考仓库 GOXF/hark-hub-go（私有，PAT 已加读写）：它直接套 Hark 网页，状态和草稿都是网页原生的，没有可直接照搬的代码。
- 未在 Windows 真机验证。

## goxf.4（2026-11-23 13:12 推送，tag v0.12.1-goxf.4，goxf/portable 19d5887）
- 增量自更新：CI 上传 zip + manifest-*.json（每文件 sha256）+ patch-*.zip（resources/）；resources 外文件全对上才走补丁，只换哈希不同的文件，校验失败不动，失败回滚；日志 BotArk-Data/update.log，update-pending.json 失败横幅。
- 更新通道：正式=tag v*-goxf.N；测试=每次推 goxf/portable 发预发布 v<ver>-goxf.dev.<sha7>，保留 5 个；设置 BotArk-Data/goxf-update.json，默认正式。
- Hark：回复后仍持续监听到空闲（10s）或 30 分钟；项目列表 工作中/完成；侧边栏 工作中·N 个项目、完成黄点、流式回复未读角标。/conversations/status 内层结构未确认，F12 有 `[hark] /conversations/status sample`。
- Muse：activity_text 非空即显示（Waiting for cooldown · N subagents）。浏览器卡片未做：缺真实数据，等用户用 BOTARK_MUSE_CAPTURE=C:\temp\muse.ndjson 抓包。
- 测试 75 文件 / 368 用例通过。PowerShell 换文件脚本、CI dev 发布与清理、真机均未验证。
- 工作树：/workspace/work/botark-{delta,status,muse}（已合并，可删）。

## goxf.5 自更新修复（2026-11-23 14:05 已提交 061fec7，tag v0.13.0-goxf.5 已推）
- 上游 v0.13.0 仅版本号；fork main 已快进 0dc49b8；goxf/portable 合并为 4a8ce2b（0.13.0, goxfBuild 4）已推。
- 用户卡在 0.12.1-goxf.1：更新后不重启、版本不变。疑因：退出后 Expand-Archive 慢无提示→用户重开旧版占锁→回滚。
- 工作树 /workspace/work/botark-upfix（goxf/w-upfix）：goxfUpdateLogic.ts、goxfUpdater.ts 已改（app 内 tar.exe 解压、杀 app 目录残留进程、update-in-progress.lock、强制退出、update.log）。
- 剩余：goxfUpdate.ts 加 portable-extracting 事件；GoxfUpdateBanner 解压中卡片；goxfSessionCookies 导出 async flushSessionCookies；index.ts 在 requestSingleInstanceLock 前调 exitIfUpdating；goxfBuild→5；更新测试；typecheck+vitest；提交→合并 goxf/portable→打 tag v0.13.0-goxf.5。
- 用户需手动下载一次 goxf.5 覆盖。
- 14:05 完成：剩余项全部做完，typecheck 过，vitest 371 全过（mcp hub 偶发超时，单跑通过）。合并进 goxf/portable 061fec7 并推送 tag。未在 Windows 实测。

## 14:40 进展
- goxf.6（1f413cb）：Hark 新建项目可留空名，Hark autoTitle。
- bee4269：侧边栏双击 bot 名/分组名重命名。
- 1ea4805：CI 快速通道（scripts/goxf-fast.mts）：分支推送且依赖/lock/electron-builder 配置/build/ 未变 → 只 electron-vite build + 重打 app.asar，发只含 manifest+patch 的 dev 预发布，实测 49 秒；否则全量。客户端测试通道接受只有补丁的 dev 版，补丁不适用时回退到最新全量 zip。未在 Windows 实测补丁应用。
- 已删除 worktree botark-upfix、botark-fast。
- 15:06 同步上游 v0.13.1（Muse Sentinel 审批修复），goxf/portable 6da9c2b（0.13.1, goxfBuild 7），fork main=66c50c2。
- ae8586a：Hark「新建」一键创建空名项目并打开（autoTitle），去掉输入框。项目重命名未做（需查 Hark 改名接口）。
- 15:12 47a06ae：新建改为草稿（activeSessionId 'hark:draft'，首条消息时 createConversation 空名 autoTitle）。
- 15:19 27bfdbc：Hark 会话续期（get-session needsRefresh→POST；/auth 外 401 先续期再重试；在线账号每 20 分钟续期）；用户图文消息保留图片。未实测。
- 15:20 a087c27：侧栏时间下小圆点（蓝=未读，橙=任务完成）。
- 15:30 000a6f3：工具卡片保持一张一张（用户要求不合并），每张下面显示在干什么（input.task/description/query… → detail）。未实测 Hark 是否在 tool_add 里给 input.task。
- 15:38 dc0f6ab：项目删除按钮（DELETE /conversations/:id，探测返回 401 非 404 说明路由存在；带确认框；归档列表也可删）。未实测。
- 15:38 626ee59：未读数字圆移到时间下方并居中（替代右侧徽标），完成=橙点。用户已在 goxf.7，日常走测试通道。
- 15:50 测试通道每 10 分钟检查更新（正式仍每天；启动 8 秒后查一次；切换通道立即查）。
- 15:58 设置页账号列表宫格模式（默认，最宽 1680px，卡片 ≥380px 自适应列数）+ 宫格/列表切换（localStorage goxf.accountLayout）。
- 16:00 adbd97b：宫格模式下整个设置内容区铺满（max-w-none），列表模式保留 820px。
- 16:08 bed42d9：更新下载改用 electron net.fetch（走系统代理，此前 Node fetch 直连 GitHub 很慢）；update.log 记录下载文件和 MB；更新提示改为右下角小胶囊（测试版 xxxx · 更新）。dev 补丁约 6.0MB。
- 16:15 11fa765：下载中可「取消」（AbortController，删半成品，恢复更新提示）；点「更新」前先重新检查，总是装最新版。未做暂停/续传。
- 16:12 额度重置时间：给了效果图（A 进度条下小字 / B 标题旁+快用完变橙），等用户选；Hark 今日额度按账号固定时刻 24h 重置、周期按订阅日；需确认 /billing/summary 是否含 resets 字段（可能要 F12 样本）；拟加每 5 分钟自动刷新。
- 16:40 018d4e9：额度已用/剩余切换（同格式只换色，剩余按 >50 绿/20–50 橙/<20 红）、重置时刻+倒计时（字段名猜测，无则不显示）、5 分钟自动刷新；上游提示关闭后记住。已发 dev。用户仍显示上游提示 → 说明还在 0.13.0（goxf.7）。
- 16:42 发现：goxf.7 与 6da9c2b 的 BotArk.exe 哈希不同（大概只是版本戳），增量规划因此拒绝补丁→退回下 155MB 完整包＝更新慢的真正原因。待办：增量规划忽略 BotArk.exe 版本戳差异或 CI 固定 exe。用户本次手动覆盖 018d4e9 补丁的 resources。
- 17:08 设置账号宫格留白：给了 grid-mock2（A 5×2 卡片/B 两列紧凑横条悬停出操作，我倾向 B），等用户选+开工。

## 2026-11-23 17:20
- e800986 推送：历史重载后用户图片靠右、在文字上方。
- Hark 重启离线排查完成（work/hark-offline-diagnosis-2026-11-23.md）；7 项修复方案待用户「开工」。疑似 24h 不续期会话，长期需自动重登。
- 账号卡片网格：Untitled UI 效果图 /workspace/work/mock/untitled-mock.png 待确认（右上开关要不要）。
- a8e211c：中途加入项目时快照里对象形式的 activeActivity/narration 被丢 → 状态行缺失，已修。
- 3255c99：离线修复（get-session 为准、20 分钟全账号重查+广播、去 POST 续期、.hark.com、退出 flush、取消登录不误删、调试日志）。未真机验证。用户说会话寿命很长，不做自动重登。
- 已通知用户 dev.3255c99 可更新（含 e800986、a8e211c）。
- Hark session_token 为持久 Cookie，Domain .hark.com，有效期约 30 天（用户 17:54 截图确认）；带 better-auth multi-session cookies。24h 假设已排除。
- 4fa5686：合并上游 v0.13.2（Muse session.start/网关自愈/rooms），version 0.13.2 goxfBuild 7；fork main 已快进。mcp hub.test 并发下偶发失败，单跑通过。
- 更新提示统一成上游底部居中 toast：效果图 /workspace/work/mock/toast-mock.png，待「开工」。字体备份 /workspace/work/mock/NotoSansSC.ttf（/tmp 会丢）。
- 用户 18:00：不用上游 toast，保留我们自己的大卡片样式；把便携版更新提示统一成「上游有更新」大卡片（效果图 /workspace/work/mock/big-mock.png），待「开工」。
- 07a6bf0：便携版更新提示统一成大卡片（Notice 组件）。已通知用户更新测试版 07a6bf0（含 e800986、a8e211c、3255c99、4fa5686）。仍待：账号卡片网格 Untitled 效果图确认。
- 18:25 用户自动更新失败：4fa5686 为完整构建（package-lock 变），07a6bf0 补丁基于新运行时 → 回退整包 4fa5686 → 替换失败，仍 0.13.1。已给手动整包链接，等 update.log 查整包替换失败原因（未解决 bug）。
- 18:28 update.log 诊断：16:19 与 18:21 两次整包更新都停在 "swap script started"+"quitting"，%TEMP% 里的 PS 脚本一行日志都没写（连 waiting for app pid 都没有）→ 脚本没跑起来/被杀（疑似杀软拦隐藏 powershell -ExecutionPolicy Bypass）。非文件占用。拟修：去掉 PowerShell，由新版 BotArk.exe 带 --goxf-finish-update 参数自己等旧 pid、替换、重启；并记录 spawn error/早退。约 40 分钟，等用户「开工」+ 是否装 360/火绒。
- 18:55 f3d5961：zip 自更新改为 Node 模式助手（goxfUpdateHelper.ts，ELECTRON_RUN_AS_NODE；整包用新暂存 exe、增量用当前 exe；写 ready 握手，助手起不来 app 不退出；下次启动清理 stage/backup）；删除 PS zip/delta 脚本（exe 单文件模式仍用 PS）。更新提示 portal 到 body 顶层 z，Muse 等原生网页视图自动让位（lib/noticeRect.ts）。4c835ad 发正式 v0.13.2-goxf.8 整包（用户需手动装一次）。6a0d965 聊天气泡右键菜单（复用 Menu，虚拟锚点）。均未 Windows 实测。
- 待开工：代理改造（proxy-mock2.png：代理池可勾平台、每代理账号上限默认不限、手动绑定不受限；账号侧栏 真直连/跟随系统/代理；现 direct 实为 mode system）；Hark 邀请好友（invite-mock.png，用 /api/invite 字段 counted/friendsPerReward/claims/landedReward，参考 hark-hub-go internal/invite）；设计审计 38 条 work/design-audit-2026-11-23.md，问用户是否先修 Top10。
- 18:58 邀请改版：官网邀请码 NKW9NC ≠ app.hark.com /api/invite 的 3MXZGT（那是兑换侧的码）。邀请数据改走 GET https://hark.com/api/invite（参考 hark-hub-go internal/invite）；「兑换」单独一节保留。效果图 invite-mock.png 已发，等「开工」。
- 19:03 已推 goxf/portable 68e7ae3（52c6571 设计规范 Top10 + 邀请进度/链接/有效期 lib/harkInvite.ts + 设置页宽度只在账号页撑宽），CI 成功。用户已在 0.13.2（goxf.8）。perf.log 正常。
- 代理改造进行中：worktree /workspace/work/botark-proxy 分支 goxf/proxy（子代理 proxy-rework），完成后合并进 goxf/portable 再推。
- 待用户：网格右上开关去掉还是做成启用/暂停账号；/billing/summary 用浏览器 Hark 网页 F12 取；Muse 抓包用 set BOTARK_MUSE_CAPTURE。
- 19:12 已推 goxf/portable dcab0e4：8709cd6 更新暂停/续传/解压取消/×隐藏；6d87f47 解压 5 分钟超时+日志、额度「已用完」+赠送到期行；合并 goxf/proxy cbd4890（全平台网络代理三选一、池按平台自动分配、上限默认不限、删池代理自动解绑、启动清孤儿绑定）。用户需手动把 Muse 号 70.39.201.51 改跟随系统。
- 进行中：hark-reply-quote 子代理（Hark 回复显示被回复消息，字段名未验证，会打 '[hark] message keys:' 日志）。
- 待用户：是否加「后台 10 分钟未看网页自动卸载」省内存；update.log（解压卡住）。
- 19:13 已推 8ccedff Hark 回复引用（字段名未验证，看 '[hark] message keys:' 日志补 REPLY_KEYS）。
- 19:17 87c697a：delta 卡在解压后=Electron fs 把 staged app.asar 当目录，sha256 挂起；改用 original-fs（src/main/fsNoAsar.ts），helper 加 ELECTRON_NO_ASAR。muse capture 启动即建文件。打 tag v0.13.2-goxf.9 整包，用户需手动下载覆盖一次（旧版自更新代码本身有 bug）。
- 19:28 推 f5ef033 goxf(perf)：手机同步未开时不建快照+图片缓存 48MB 上限；localStorage 每秒最多写一次；闲置 10 分钟且不忙的 bot 裁到 50 条，打开时重载。Dot/无会话ID 不裁；当前 bot 无虚拟滚动。未真机测。
- 20:31 tag 构建因 goxfBuild 未改失败；bb42cf8 改 goxfBuild 9 重打 v0.13.2-goxf.9（含 f5ef033）。定时任务 43a5e74c 20:45 起查 zip。规则：打正式 tag 前必须同步改 package.json goxfBuild。
- 20:40 任务面板效果图 work/mock/tasks-mock.png（参考 Xircth/VibeX 看板：进行中/等你处理/已完成，卡片=会话，含需求+状态+停止/批准/重试），等「开工」。设计审查实际剩 21 项（清单已发用户），等用户选。perf.log 提醒任务 4b70f8b1 改到 2026-11-24 18:00。
- 20:42 任务面板效果图 v2 基于用户真实截图：work/mock/tasks-mock2.png（tasks2.py），侧栏「工作区」上方加「任务」行，中间三列看板，右栏收起。等「开工」。
- 20:45 任务面板 v3：tasks-mock3.png，保留右栏，StatusBadge/Button sm/SegmentedControl xs，等「开工」。
- 20:55 任务面板 v4（用户否了独立看板页，要参考 Orca/T3 Code）：tasks-mock4.png（tasks4.py），只改侧栏——顶部「需要你」分组带批准/重试，工作中/刚完成的 bot 第二行显示状态+当前步骤，聊天窗不动。等「开工」。
- 20:55 设计审计修复已推 goxf/portable bb42cf8..f5e8789（13 提交）：d1afd2c #14#15 UnreadBadge/StatusDot；01d9652 #3#5#11 Notice×用IconButton、描述 caption+2行截断、更新通道行加载时禁用占位；77ee1f1 #27 群聊拖放提示改 toast 外观（仍左下）；8fa7808 #28 RoomInspector 原生 select→Select；8e56c11 #29 AddBot 批量导入离开确认改 App 内 Dialog；c3b2558 #30 聊天主按钮→Button primary sm（6 处；选项 chip 未改；授权链接 <a> 仅对齐 h-7 样式）；9d9a480 #26 工具调用两列；f2f8113 #25 重载用户图片 max-w-64；486871e #31#32 共享 ImageLightbox(portal, shadow-dialog)+ImageOverlayButton；e598505 #33；7f84cf7 #34；e5d7bbd #19；f5e8789 #23#35#36。#2 早已修（Notice error 属性）。跳过 #8 剩余（悬停已在 52c6571 修好；剩余未分层规则是故意压过 li 的 items-center 和外层卡片 utilities，挪进 @layer components 会把宫格和 #6 弄坏，改 Tailwind 变体需 6 列表+6 外层大改且无法本地目测）。#4/#38 按要求未动。typecheck 过，vitest 430/433（hub.test.ts 全量下超时，单跑 7/7 过）。均未 Windows 实测。
- 21:12 修 goxf.0 显示 bug（87c697a 改 original-fs 后读不到 asar 内 package.json → goxfBuild 0，更新判断也错）：6cc379a 用 node:fs 读，已推测试通道。审计第二批 f5e8789 已推。
- 21:15 用户确认 #4（更新卡片置顶最高层级）按其要求保留，审计清单划掉。

## 搁置待办（用户说需要时再做）
- #38 字号收敛（2026-11-23 搁置）：渲染层约 1000 处硬编码 text-[Npx]，12 种小字号（9–14.5px）；方案收敛为 11/12/13/14 四档 token。改动面最大、优先级最低。详见 work/design-audit-2026-11-23.md #38。
- 21:20 Muse 额度显示「用量不可用」：QuotaSection 经 cleanSidebarError 静默隐藏兼容类错误（action 轮换/未登录 hatch_sess）。提议：灰字显示原因+原始错误写 perf.log（~15 分钟），等用户回复是否出效果图。上游已发 v0.14.0（a3c3ce7），未合。
- 21:23 Muse 额度原因提示效果图 work/mock/musequota-crop.png（musequota.py）：A 灰字「额度接口已变」，B「网页登录已失效」+重新登录；等「开工」。已请用户从 muse.ai/settings 抓 Next-Action 值+响应。
- 21:35 91878a1 Muse 额度原因提示（errorCode: action_not_found/parse→「额度接口已变」，signed_out→「网页登录已失效」+重新登录 Button ghost sm 调 openMuseLogin；perf.log 记 `muse-quota <id> <code>: msg`）。
- 21:35 62f0092 合上游 v0.14.0（version 0.14.0，goxfBuild 仍 9）：冲突 package.json/harkIpc/harkStream.test/ipc.ts，projectHistory 同时带 live 和 browserPreview。typecheck ok，vitest 444/444。已推，CI 测试通道构建中。
- 结论：侧栏「在线」需要 partition 里有 hatch_sess（museSessionManager ~325），所以 cookie 没丢；若出现「网页登录已失效」是 muse.ai 拒绝了该 cookie（401/403）。更可能是 Server Action id 轮换。
- 21:39 dev 版 v0.14.0-goxf.dev.62f0092 已发布（21:37，zip 155MB + patch 6MB）；不需整包，应用内补丁更新即可。
- 21:48 96857a8 Muse 额度 Server Action 新 id 40e0249eeae158685b6a8d0c3b203f53dd4f2c7d63（用户抓包，POST /），postAction 先试 / 且 200 非额度内容时继续试 /settings。
- 21:52 任务面板参考图已发：Orca agent-statuses（onorca.dev）、T3 Code 新侧栏（Theo X 2079892861689254129）、Vibex（linux.do/t/topic/3150023，用户说的 VibeX 是这个 GPUI 多智能体工作台）。v4 接近 T3 Code 做法，仍等用户定方向+「开工」。
- 21:57 用户发 Vibex 截图（files/uploads/image-170ea6d01844.png）：顶部 看板/工作区/协作空间 切换，看板模式左侧会话列表按状态分组带计数，聊天不动。提议 v5：顶部「会话/任务」切换，任务模式分 等你处理/进行中/已完成；等用户同意出图（约 20 分钟）。
- 21:59 用户：Vibex 协作空间比我们群组方式好多了，要群组也能多组干活。我方差异：CollabRoom 单群聊轮流发言；Vibex Task Team=总管拆派、成员各开子会话并行、侧栏组下挂子任务状态、中间分屏。提议群组改「任务组」（组内并行+多组同时跑），等用户确认范围后出效果图（约 30 分钟），「开工」才写代码。

## 交接 2026-11-23 22:00（额度剩 10%，16 小时后重置）
- 用户确认「任务组」范围：多个群组同时干活 + 群组内 bot 同时跑（并行，不再轮流发言）。
- 下一步：出效果图 v5（约 30 分钟），基于用户最新截图，参考 Vibex Task Team（/tmp/g.jpg 已失效时重下 https://cdn3.ldstatic.com/original/4X/5/7/8/5784c3982f625d103e1839dd1cef29104b2fc988.jpeg）：
  1. 侧栏群组可展开，下挂每个成员子任务 + 状态（进行中/等你/完成）+ 用时，组标题带「N 运行中」。
  2. 中间 群聊 / 分屏 切换，分屏同时看多个成员。
  3. 顶部「会话 / 任务」切换（Vibex 看板式按状态分组）。
- 代码落点：src/renderer/src/rooms/（model.ts CollabRoom: mode manual|auto, cursor 顺序轮流 → 改并发派发）、RoomView.tsx、roomStore.ts、sidebar/BotList.tsx。等「开工」才写。
- 继续命令：cd /workspace/work/botark && git checkout goxf/portable && git pull && python3 /workspace/work/mock/tasks4.py（以 v4 脚本为底改 v5）

## 2026-11-23 22:30（新账号接手）
- 新账号项目工作区：/workspace/projects/611143f9-c3e5-4009-8c13-e0450fd350a0/work/botark；效果图在同级 work/mock/（v5.py 生成，字体 NotoSansSC*.otf）。
- 任务组 v5 效果图已出：v5-A-split.png（会话模式：侧栏组下挂成员子任务+状态+用时，中间分屏 3 成员，右栏派发方式 总管拆分/全员同题/手动@、同时运行不限）；v5-B-tasks.png（任务模式：等你处理/进行中/已完成，群聊内并行进度条）。等用户「开工」。
- 本账号尚未保存 GitHub PAT，暂不能推送；Muse 相关事项本账号不处理。
- 22:35 用户否了「任务组」：要的是每个 bot / 每个群聊各自正在进行的任务，按状态区分。v5 作废。出 v6（work/mock/v6.py）：A 任务视图（顶部 会话/任务 切换，bot 与群聊混排，分区 等你处理/进行中/刚完成/空闲折叠，卡片=谁·任务·当前步骤·用时）；B 会话视图内嵌状态（状态筛选 chip、头像状态点、第二行换成当前步骤）。等用户选 A/B/都要 +「开工」。
- 22:40 v7（work/mock/v7.py）：用户要顶部中间 bot 胶囊左右各加一个入口：左「任务」、中=会话（当前 bot 胶囊+状态小字）、右「协作」，点哪个进哪个页面；侧栏去掉会话/任务切换，保留状态点+筛选。任务页=三列看板 等你处理/进行中/刚完成（bot+群聊混排，点卡片回该 bot 会话）；协作页=群聊列表带状态。等「开工」。
- 22:45 用户：图片预览缺左右切换。已做（本地提交，未推送——本账号没 PAT）：ImageLightbox 打开时收集页面里带 data-lightbox 的缩略图（MessageBubble 平台图片/用户附件、MarkdownText 图片），两侧圆按钮 + ←/→ 键循环切换，文件名旁显示 n / N，切换时缩放复位；非初始图的保存用 a[download]。typecheck:web 过，未 Windows 实测。
- 22:50 v8（work/mock/v8.py）用户定稿方向：顶部 任务 · [当前胶囊] · 协作（「群聊」改名「协作」）。会话页侧栏只有 bot，不出现群组、不显示任务状态；协作页侧栏只有群组，展开=组内各成员会话；任务页=正在工作（进行中+等你）的会话，中间 2×2 并排集中显示各自的工作（任务、最近几步、当前一步、用时、补一句、打开）。等「开工」。v6/v7 的侧栏状态点/筛选作废。
- 22:40 新 bug（用户截图）：BotArk 原生 Hark 对话丢内容——浏览器实时卡片（GitHub 2FA 画面 +「需要采取行动」）和「输入你的 Github 验证码」表单按钮在原生聊天里都不显示，只剩「等待任务完成…」，只有「项目」网页视图里看得到。之前 request_secret 表单渲染差也是同一类。修法方向：HarkAdapter/harkStream 识别这类卡片事件，原生里至少渲染成一张「需要你处理 → 打开网页视图」卡片。先出示意图，等「开工」。
- 22:45 PAT 已建（hark-botark-push-2，到 2026-12-23，仅 GOXF/botark + hark-hub-go，Contents/Workflows 读写）。已推送 goxf/portable 到 9c91e49，测试版构建 run 45196785605 进行中（含图片预览左右切换）。
- 22:55 本地已合并上游 v0.14.1（冲突：package.json、HarkAdapter.ts/test — 保留草稿项目 + 上游 Stop/abort 检查），version 0.14.1、goxfBuild 10；typecheck + 455 测试通过。未推送、未打 tag，等用户确认后打 v0.14.1-goxf.10 完整包。用户机器显示 0.13.2-goxf.0（自更新没生效），要求直接给完整包。
- 23:00 v0.14.1-goxf.10 完整包已发布。Hark 原生丢卡片：远程浏览器条（HarkBrowserCard，上游 #55）goxf.10 里已有但默认折叠；验证码/表单没做——数据已在 snapshot.asks（harkClient extractAsks，右栏 HarkInfoSections 在用）。示意图 work/mock/v9-hark-ask.png：浏览器条等你时自动展开+橙框；聊天里「需要你」卡（验证码原生填，登录/卡片/密钥→在网页里填）；侧栏「需要你：…」+橙点；胶囊=等你处理。等「开工」，约 1.5 小时，走测试通道增量。待查：提交验证码的 Hark RPC（需在网页里抓一次）。
- 23:20 已做（测试通道增量）：① v9 Hark「需要你」卡：shared/harkAsks.ts（分类 code/credential/confirm）、projectHistory 带 asks、HarkAskCard.tsx（验证码/允许拒绝走 POST /messages/tool-response，未在真机验证；失败提示「在网页里填」）、浏览器条等你时自动展开+橙框+5 秒刷新、HarkProjects 把 activity 设为「需要你：…」。② 文件下载进度：main/goxfDownload.ts 流式下载到「下载」目录（net.fetch 走系统代理），卡片显示 %·MB/MB+进度条、取消、打开文件夹。typecheck + 458 测试通过。待用户 Windows 实测：验证码提交是否被 Hark 接受。

## 2026-11-24 11:10 已做（测试通道增量）
- 「处理中…」不变：发送尾流和项目流两路写同一状态行，项目流读数为空时把进度文字覆盖成 null。HarkProjects 空读数保留上一句；liveStatus/livePhrase 无旁白时用正在运行工具生成「正在用浏览器：…」（harkRunningToolLine）。未真机验证；若仍只显示处理中，需抓 /sync/conversation 帧看旁白字段名。
- 输入框待发送图片缩略图可点开 ImageLightbox 预览（已发出的图原本就能点）。
- 11:15 追加：回合结束后 Hark 仍在等后台任务（官网「正在等待构建完成」），原生不显示。liveStatus 对最后一条回复里仍 running 的工具 / 活动面板也判忙并出文字；narration_*/activity_* 改名操作兼容；便携版写 BotArk-Data/hark-frames.log（1 MB 轮转）记录帧字段。若仍不显示，让用户发 hark-frames.log。
- 11:25 追加：状态行/侧栏/气泡不再用 thought（官网不显示的英文内部思考，如 Let me find the logs…）。官网旁白「正在查询数据库记录。」字段仍未对上，等用户发 hark-frames.log。
- 11:30 根因（hark-frames.log）：narration 是对象 {line, lineKey, live, visible, working, answered, since, messageId}，旧代码只认 label/text，所以一直为空。已改 harkActivityLabel 读 line、answered/working:false 视为结束，working:true 判忙；消息级 narration 同样按对象读。
- 11:30 用户决定：旁白不翻译，照模型原文显示（不做 lineKey 映射/翻译服务）。

## 2026-11-24 12:40 进度
- Hark 登录卡原生填写：已抓到接口 POST https://hark.com/api/secrets → POST /api/messages/tool-response；还等用户发两条的 Payload + secrets 的 Response 截图（密码打码），拿到后约 1h 做原生表单。
- v10 效果图（work/mock/v10-A-card.png / v10-B-full.png）：顶部浏览器条改成对话内卡片（当前步骤/计划/放大/缩小/关闭/需要采取行动），放大=全屏，新增计划常驻右侧、截图记录、保存截图、在网页里接管。等「开工」（约 1.5h）。计划步骤数据源未核实，没有就显示旁白记录。
- 12:55 `87f6453` 登录卡原生填写：HarkAskView.login {scope,label,fields}（harkAsks.loginSpec；卡片/密钥/token 仍去网页；无 scope/domain 时也去网页）；HarkAskCard 表单 账号+密码(眼睛) → POST /secrets {type:'login',scope,label,conversationId,fields} → 取 id/secretId → POST /messages/tool-response value=JSON {secretId}。BotArk 不存密码。
- 13:05 `c358114` v10 开工完成：HarkBrowserCard 重写，放到对话末尾（MessageList 之后、需要你卡之前），实时/网址/时间、截图点开全屏、当前步骤胶囊、计划（=旁白记录，Hark 流里没有计划步骤）、全屏/收起/关闭、等你时「需要采取行动」；全屏（portal, Esc）带计划、截图记录(最多 24 张)回看、保存截图、在网页里接管。测试 462 过。等真机反馈。
- 13:20 `b21f73a` 更新卡：机器人回复中点「回复完更新」=排队自动装；手动检查更新清除 × 掉的卡。用户当时因 Hark 回复中按钮灰 + 卡被 × 而没更新到 c358114。
- 13:35 `d419223` 更新提示：查到新版一律「发现新版本」，手动检查弹 toast；能否马上装用橙字 note 另起一行（用户要求两者分开提示）。
- 14:35 `d0c9d52` 浏览器卡对齐消息列、结束收起/无图隐藏、failed 红叉。
- 14:40 `84395e7` 侧栏「已休眠」标记（trimmedBots，闲置 10 分钟已裁记录）。闲置卸载早已有（f5ef033 + 内嵌网页 90 秒休眠），用户答「要」即此。账号网格右上开关只在旧效果图里，删掉此项。
- 用户看了 v8 仍不满意，参考 t3code / Orca / VibeX。已提议 v11：主界面=左侧账号→会话树+状态点、中间 1/2/2×2 分屏、右侧浏览器/文件；看板（VibeX 式）做第二页。等用户确认再画（约 40 分钟）。
- 14:55 v11 效果图已发（work/mock/v11.py → v11-A-workbench.png 工作台：账号→会话树、1/2/2×2 分屏、右栏浏览器/文件/额度；v11-B-board.png 看板五列）。等「开工」，代码约 3–4 小时。
- 15:00 用户要顶部「看板 · 会话 · 协作」三入口。v12 效果图已发（work/mock/v12.py → v12-1-board / v12-2-sessions / v12-3-collab）：看板无侧栏五列含群组；会话页侧栏只有会话+布局 1/2/2×2+右栏浏览器；协作页侧栏群组展开成员、右栏成员/分工/文件。默认打开看板（待用户确认）。等「开工」，约 4 小时。v11 作废。
- 15:05 宫格操作提议（待用户确认）：t3code 式固定布局 1/2/2×2 最多 4 格，点侧栏进当前格；加 Orca 式拖到格子边缘新开、Ctrl+\ 分屏、Ctrl+1~4 切格；暂不做格内标签；右栏唯一跟当前格；布局与内容重启保留。
- 15:10 网上反馈调研已发（t3code #27874/#6746/PR#40923，Orca #8377/#25461，Reddit/HN）。结论：细看≤4 格、更多用看板；侧栏顺序固定；状态醒目+后台通知；切换不丢会话/滚动；格内不嵌标签；可弹出独立窗口。v12 待补：侧栏固定顺序、弹出窗口、后台通知。仍等「开工」。
- 14:53 用户认可人性化做法 7 条 + v12 补项，但分屏改为 Orca 式自由切分（不设 4 格上限）：拖到边缘切分、Ctrl+\ 右分、Ctrl+Shift+\ 下分、可嵌套、分隔条可拖。我建议加最小格宽（约 360px）防止字太小。待用户选：先重画 v12-2 会话页 mock（约 20 分钟）还是直接「开工」（估算由 4h 增至约 5.5h）。
- 15:00 用户定：最小格宽 360px；先出效果图。v13（work/mock/v13.py → v13-1-free-split.png 右栏收起三列嵌套、v13-2-drag-split.png 拖到边缘切分+360px 拒绝提示）已发，顶栏「布局 1/2/2×2」换成 向右分/向下分/均分。等「开工」（约 5.5h）。

## 2026-11-24 15:15 v12/v13 开工（分支 goxf/v12-workspace，草稿 PR → goxf/portable）
- 用户 15:00「开工」；15:10 要求进行中的工作也进 PR/Issue，方便额度不够时交接。PAT 无 PR 权限（403），PR 和 Issue 用浏览器（GitHub 已存登录）创建。
- 已完成（fd6b66e）：lib/paneTree.ts(+test) 二叉切分树、最小 360×240、ratio 边界、均分、拖放区；store/paneStore.ts（view/startView/tree/focus/stash 最大化/scroll，持久化 botark-panes-v1）；components/workspace/{PaneGrid,WorkspaceTopBar,BoardView}.tsx；services/workspaceSync.ts（聚焦格↔selectedBotId、删 bot 清格、离屏回复/完成/需要你 系统通知、Hark ask 计数）；ChatArea 加 botId/focused；MessageList 滚动位置还原；Ctrl+\ / Ctrl+Shift+\；设置「启动时打开」；Sidebar 按页过滤；harkWork 可见=所有格。
- 限制：一个格 = 一个 bot（同一 Hark 账号的两个项目不能同时开两格，因为消息按 bot 存）。
- 待做：侧栏 Hark 项目挂在账号下、格号角标；真机测试；合并到 goxf/portable 出测试包。
- 下一版（Issue）：格内标签页、弹出窗口、手机分屏、任务流水线（基于管理员调度）、群组之间交接（定稿交给另一个群）。
- 15:25 网页内验证（playwright + dist/web，假数据）：看板五列、单窗、Ctrl+\ / Ctrl+Shift+\ 切分、360px 拒绝提示、拖到边缘拒绝/向下分、重启后布局还原、启动页看板 都正常。修了 ChatArea hooks 顺序（格子在空/有 bot 间切换会崩）。分屏时格子标题栏只留「新对话」+ 最大化/关闭；侧栏显示格号角标。
- GitHub：草稿 PR #1（goxf/v12-workspace → goxf/portable）；仓库已开 Issues，下一版 #2–#7（同 handoff/next.md）。
- 侧栏「Hark 项目挂在账号下」没做：每格标题栏已有 Hark 项目切换下拉，重复；如用户仍要再做。
- 已快进合并到 goxf/portable（a3c1a43），测试包 v0.14.1-goxf.dev.a3c1a43（CI 出包后在 Releases 预发布里，未核实是否已发布）。

### 换账号接手从这里开始（15:28）
1. 先读 handoff/README.md 规则，再读本节；下一版待办 = handoff/next.md = GitHub Issue #2–#7；进行中 = 草稿 PR #1（已快进进 goxf/portable，PR 可直接关或留作记录）。
2. 等用户回答：① 默认打开 看板 还是 会话（现为看板，设置可改）；② 装 dev.a3c1a43 真机测：看板、切分/拖放/360px、重启还原、格号角标、后台通知；③ 早先未回：登录表单、浏览器卡、「已休眠」、更新卡、Windows 检查；④ 任务流水线（Issue #5，估 1–1.5 天）要不要开工。
3. 已知：src/main/mcp/hub.test.ts 全量跑偶发 3 个超时，单跑 7/7 通过（负载问题，非本次改动）。
4. 本地看界面：npx vite build -c vite.web.config.mts → 起静态服务 → playwright 打开 ?e2e=1，用 window.__bothub.store 灌假数据。
5. 推送：只推 origin 的 goxf/*；作者 GOXF <785937070@qq.com>；PR/Issue 用网页（PAT 无权限）。

## 2026-11-24 15:45 分支 goxf/feat-pane-tabs（Issue #2 格内标签页 + Issue #7 同一 bot 多对话分格）
- 格模型：叶子 = tabs[] + active；标签 = botId + 可选 conversationId（Hark 项目 / Muse·Hermes·Antigravity 会话）。旧 v13 布局（botId 叶子）自动升级（readPaneNode）。
- 标签条：分屏时或格内 ≥2 个标签时显示；点击切换、×/中键关闭、拖到别的格中间=并入、拖到边缘=切分；格内最后一个标签关掉则格关闭。
- 新开标签：侧栏 Ctrl/⌘+点击；侧栏拖到格中间（原「替换这一格」改为「加为标签」）；右栏会话列表（Muse/Hermes/Antigravity）中键或拖到格边缘；Hark 项目下拉中键。
- 聚焦标签决定 bot 当前对话（switchConversation）；在聚焦格切对话会把标签钉到新对话。非当前对话的标签显示只读镜像（ConversationMirror），Hark 实时（observeProject 改为按 subscription 并存），其他平台打开时读一次历史；点一下该格即切过去可发送。
- 不支持多对话（退回只按 bot）：Grok（会话绑定 agent，无会话列表）、Cue、Dot；群聊在「协作」页，不进会话格。
- 未真机/未网页目测（沙箱缺 chromium 依赖 libatk）。
## 2026-11-24 15:50 弹出独立窗口（next.md #2，分支 goxf/feat-popout，未合并）
- b7c9128：格子标题栏「弹出到独立窗口」→ 独立 BrowserWindow（同一渲染包 `?popout=<botId>`，只有聊天+输入框）；「放回主窗口」或关窗=放回（能右分就右分，否则进当前格）；侧栏点已弹出的会话=聚焦那个窗口。
- 同步：主窗口是唯一真实 store（适配器/持久化只在主窗口），节流 100ms 推补丁给弹出窗口；弹出窗口的 store 动作经主进程转发到主窗口执行（同手机同步 sendCommand 的按 id 应答）。弹出窗口不写 localStorage。
- 内嵌网页（WebContentsView）随会话移到弹出窗口、放回时移回（Muse pinned 辅助视图不动）。
- 位置大小存 userData/goxf-popouts.json，退出时开着的下次启动恢复（显示器不在就用默认位置）。Windows 上关主窗口=退出（弹出窗口保留到下次）。
- 验证：typecheck 过，vitest 479/479；网页版双页面 + BroadcastChannel 模拟主进程中继：弹出、主→弹实时消息、弹→主发送、放回都通过。未在 Windows/Electron 真机跑。

### 2026-11-24 15:50 合并
- ed80895：合并 feat-pane-tabs（1d0ce7d，格内标签 + 任意 bot 的会话单开一格）和 feat-popout（b7c9128，弹出独立窗口）；弹出时关掉该 bot 所有标签；ChatArea 恢复 headerExtra（PopoutApp 用）。typecheck ok，vitest 497/497。
- 效果图 v14（/workspace/work/mock/v14.py → v14-1-pipeline.png 流水线、v14-2-group-handoff.png 群组交接）已发，等「开工」（流水线约 1–1.5 天，交接约 2h）。
- 已知坑：回复中途切会话后半段落到新会话；恢复时账号未上线标签可能跟随当前会话；只读格滚动位置按 bot 存；弹出窗口里 Muse/Grok 授权卡未验证；主题不实时同步到弹出窗。
- 3d002c5：聊天里单张图片卡片贴合图片宽度（原来右侧留白）。未截图验证，等真机看。
- e78e1b1：默认打开「会话」（旧存档的看板自动迁移）。
- 131d132：合入上游 PR #50（6be4cba，Hark 工作区网页门户 + cloudflared 隧道 + 写入审批 + 相对路径提示；Grok rendered_card_kinds 部分不取，v0.14.1 #54 已修）。511 测试过。待真机：cloudflared.exe 放 BotArk-Data\bin、开门户/写入审批弹窗、Windows 路径、Hark 成员实跑、Grok 发送。
- 盘点第 4 项（Hark 验证码卡）其实 11-23 已做，只待真机。

## 2026-11-24 16:50 任务流水线（Issue #5，分支 goxf/feat-pipeline，未合并）
- 看板顶部加「状态 / 流水线」切换（存 botark-pipeline-v1）；状态视图内容不变，只多一行切换。
- 代码：src/renderer/src/pipeline/{model.ts 纯状态转换+关卡, pipelineStore.ts 持久化+派发, PipelineView.tsx, pipeline.test.ts}；BoardView.tsx 只加切换外壳。rooms 代码未改，只调用现有 submitBrief。
- 流程：新任务→需求；开了管理员调度时自动把「只拆分、写 执行者：名字 + 编号步骤、以 [FINAL] 回复」发进管理员调度群，解析出建议执行者和步骤→分配（确认分配 / 改给…；没开管理员就「去分配」手选）。执行者=单个 Bot（sendMessage 发到它的会话）或群组（submitBrief，群里 [FINAL] 自动推到 Review）。Bot 需手点「开发完成，提交 Review」（取它最新回复当产出）。新任务可选评审组，进 Review 时把需求+产出发给评审组，其 [FINAL] 显示在关卡上。Review / 人工确认：通过 / 打回（一句话原因，回开发第 N+1 轮，原因发给执行者）。上线列：确认上线对话框，可填 http(s) 上线地址（确认后浏览器打开），留空只标记。不跑命令、不打 tag。
- 同一个群的多条 brief 排队（submitBrief 会中断群里正在跑的回合）。
- 未做：命令型上线钩子（需新增主进程执行任意命令的 IPC，安全面大，故意没做）；真实「步骤 3/5·改了 N 个文件」（Bot 没有这类数据，只显示当前活动/群里第几轮）；Bot 开发完成自动识别；构建结果回写卡片；卡片编辑。
- 验证：typecheck 过，vitest 517/517；网页版假数据截图：六列、关卡、打回输入、上线对话框、新任务、只看要我处理的、切回状态 都正常。未在 Windows/Electron 真机跑。
## 2026-11-24 16:20–17:05 群组之间交接（Issue #6 / next.md 第 5 项，分支 goxf/feat-handoff，未合并）
- 按效果图 v14-2 做：[FINAL] 定稿卡下 复制 / 重新生成 / 交给其他群组；选择框列出其他群组（成员数 + 空闲/进行中）、附言、「由X组（管理员）自动开工」开关（手动 @ 且无管理员的组开关置灰：「收到后由你点名」）。
- 对方组收到「<源组> 交来需求」卡：附言 + 引用（引用 · 源组 bot 的定稿 [FINAL] 时间）+「查看原消息 →」跳回源组并定位高亮；自动开工 = submitBrief 正常派发（管理员组先给管理员）。turnPrompt 把引用当需求原文（isHumanRoomMessage 认 handoff 消息）。
- 右栏新标签「交接」：交接链 需求(你) → 各组(定稿/待开工/读需求中) → 人工确认(你)，带时间；交接规则 3 条。顶栏左侧 交接链 面包屑。侧栏收到的组显示「新需求」，打开即清。
- 数据：CollabRoom.handoffChain（链上所有组共享同一数组）/handoffUnread，RoomMessage.handoff {roomId,messageId}，随 rooms 持久化。submitBrief 新增可选 handoff、start=false（只发不开工）。
- 代码：rooms/handoff.ts(+handoff.test.ts 4 测)、rooms/HandoffViews.tsx；RoomView/RoomInspectorPanel/roomStore/model 只做增量改动（方便和 goxf/feat-pipeline 合并）。
- 「重新生成」= 用该定稿之前最后一条需求（含交来的引用）重新派发，会在群里再出现一次需求。
- 已知：右栏 4 个标签后「工作区/Slack」字被截断；链上组被删显示「已删除的群组」。网页版 playwright 假数据目测通过（选择框、交出、对方卡片、查看原消息跳回、右栏链）。未在 Windows/Electron 真机跑，未用真 bot 跑自动开工。
- 17:50 修：引用回复在气泡里重复显示（服务端文本带「> 引用」→拆回引用条，lib/quoteText.ts）；发送后短暂两条（本地消息已被服务端副本替换却仍保留，现跳过）；切回会话跳到上面（去掉滚动还原，切回总是到最新，ResizeObserver 在图片/卡片晚加载时保持贴底）。
- 2026-11-25 17:55 修：从「任务」切回 会话/协作 仍显示任务板（setScope 在看板时只改范围不换页；且进看板时侧栏范围没变，点已选中的「会话」不触发）。现在侧栏 会话/协作/任务 = 换页；进任务板侧栏同步到「任务」。
- 2026-11-25 18:00 侧栏会话行：未读数/完成点移到行右侧垂直居中（⋯ 的位置，悬停时被 ⋯ 替换）；悬停时文字列右侧留 24px，⋯ 不再压住预览文字。
- 2026-11-25 18:05 协作侧栏群组行：悬停时文字右侧留位，⋯ 不压字（成员行用 BotRow，已随上条一起改）。
- 2026-11-25 18:35 合入 客户反馈分析 项目的补丁：群聊 已送达但没回复 ≠ 未送达（提示文字/失败行区分）、群聊回合等 Hark 10 分钟、迟到回复 20 分钟内补发进群。与 43c7bfd（已读则推进 cursor）合并：delivered 也推进 cursor。

### 2026-11-25 18:50 侧栏未读角标 v15（选 C）
- ecf77e6 BotListItem：行右侧一列 = 上「格N · 时间」，下蓝色圆形未读数（UnreadBadge 原样式）/完成点；悬停整列淡出换 ⋯。名字旁的浅蓝方块格号已去掉。效果图 work/mock/v15-badge.png。测试包 dev.ecf77e6 待用户确认。

### 2026-11-26 11:30 Hark 连接按钮
- MessageBubble text_with_button: hark:connect 拿不到 startUrl 时打开 app.hark.com/settings/connected-accounts，不再发英文「Connect github」；失败原因 console.warn。
- 0073619: hark-frames.log 记录连接卡按钮(buttons)和 /connectors 调用结果，等用户点一次「连接 GitHub」后发 log 查原因。
- 根因（用户 log 11:35）：Hark 连接卡是 entry card actions[{kind:connect_connector, connector:github, onConnected:resume_agent}]；mapHarkRichWidgets 没给按钮 command，渲染层从不请求授权链接，直接发「Connect github」。修复：按钮带 command hark:connect:<connector>，走 POST /connectors/link-sessions；拿不到链接开连接账号页。link-sessions 的请求体是猜的，看下次 log 的 call 行确认。

## 2026-11-26 14:10 Merged upstream v0.16.0 (5651f8e) — branch goxf/merge-upstream-0.16, fast-forwarded into goxf/portable
- Merge commit `6d0d11f` (merge: upstream v0.16.0 into goxf/portable), then `fbe0a0b` brought in fe82973 (Hark asks dock) cleanly. version 0.16.0, goxfBuild stays 13. package-lock = upstream's (deps identical).
- Verified: tsc node + web clean; vitest src/main 503/503, renderer+shared+adapters 410/410; `vite build -c vite.web.config.mts` ok. Not run on Windows/Electron.
- Conflict resolution (24 files):
  - pages.yml: upstream build/deploy split + action bumps; `if: github.repository == 'qybaihe/botark'` on both jobs.
  - package.json: 0.16.0 + goxfBuild + dist:portable. index.html CSP: union (media-src data: blob:, frame-src 'self' blob:). main/index.ts: kept appendFileSync import.
  - Proxy (accountProxy/museIpc/ipc/bridge/preload/ProxySection/ProxyPoolSection): both sides had a proxy test on channel `bothub:muse:proxy:test`. Kept fork's `testProxy({accountId|poolId|draft})` (session-based, supports 直连/系统/代理 modes) for the account panel; added upstream `testProxyPool(ids)` batch probe (latency, exit IP, country, concurrency) for the pool page; its results are also written to the pool item's `lastTest` so auto-assign still skips dead proxies. Upstream `testAccountProxy` kept as an exported function (its test passes) but has no IPC handler. Account ProxySection = fork's (网络代理: 直连/跟随系统/代理 + 测试连通). ProxyPoolSection = upstream's file with fork logic ported: 分配给 platform chips, 每个代理最多 N 个账号, multi-account chips per proxy, 导入并分配, 按设置分配给现有账号, plus upstream 全部测速 / per-row Activity button / 移除失效 / latency+country badge.
  - SettingsView split: fork changes ported into GeneralSettingsSection (启动时打开 StartViewPicker, GoxfChannelRow, purge uses assignedAccountIds + mode 'system'), PlatformAccountsSection (Hark grid tiles + 粘贴 Cookie 导入 collapsed, goxf-acc-list, secondary buttons, autoAssignProxyPool on quick add, HarkSessionLine), SettingsView (宫格/列表 toggle, full width grid). goxfAccountLayout is now a shared store (useSyncExternalStore) because the toggle and the Hark grid live in different components.
  - MessageBubble split: MessageBubble.tsx = fork body (recall, menus, quote, narrow labels, Hark connect button `hark:connect:<provider>`, ask/browser cards) minus media code; MediaPreview.tsx = upstream file with fork WorkspaceImage (tiles), MediaParts (download progress) as `MediaPreview` (+ `MediaParts` alias for RoomView), UserAttachmentItem, shared ImageLightbox; getMessageMedia keeps "user picture from server only when local attachments are gone". SessionInteractiveCard.tsx got fork's "实时画面在 Muse 网页里" change.
  - MessageList: upstream file (80-message window, 显示更早 N 条消息, keyed per conversation so switching always remounts at the newest message, ResizeObserver pin) + fork @container/msgs (narrow action row), rounded-xl, 800 ms post-mount guard against layout scroll events.
  - ChatArea: fork version + upstream lazy OnboardingStage + DS Bot login label; fe82973 dock (max-h-[45%]) intact.
  - App.tsx: fork workspace views (任务/会话/协作, PaneGrid, BoardView, popout) + upstream lazy SettingsView/RoomView/RoomInspectorPanel/dialogs (OnDemandDialog) inside Suspense.
  - botStore: trimmedBots + dismissedDsBotAgents; customName + nameOrPlatformDefault; fork fetchSessionMessages kept for Muse/Hermes/Antigravity switches; proxyPoolArgs/autoAssignProxyPool kept. Fork harkHistory (reply quotes, splitLeadingQuote, no thought) and mergeHydratedMessages (comparableText, hasBody, attachments kept) moved into historyNormalizers.ts. ConversationMirror imports harkHistory from historyNormalizers.
  - Rooms: RoomView = fork view; sidebar list (group rows, member rows, drag-drop, 新需求 badge) moved into upstream's RoomSidebarList.tsx using fork code. model/roomStore: NO_REPLY_ERROR / RoomTurnError / late replies / handoff kept; Hark members now use upstream's plain-language frame in turnPrompt (fork's assistantTurnPrompt removed, along with its old test; upstream's equivalent test passes) + workspace portal. messageWithReferences = upstream text param + fork [图片] lines. Workspace tool hint keeps "never /workspace".
  - workspacePortal*.ts + tests, hub.ts: upstream versions (#74).
  - dotClient → dotAuth: fork resolveDotProxyUrl (per-account network mode) ported. muse-native chat → chatExtractors: file-presentation file card + `mime` key ported; captureLine/BOTARK_MUSE_CAPTURE and file-card text fix stay in chat.ts.
  - Test change: botStoreSessions "maps Hark content…" now asserts the thought-only row is dropped (fork hides Hark thought).
- Left out / at risk: upstream ProxySection's 测试延迟 button (fork's 测试连通 covers it, no country shown on the account panel); some ported settings lines have odd indentation (cosmetic); upstream new settings files keep a few rounded-lg buttons (capsule pass not re-done).

## 2026-11-26 14:10 quoted image reaches the bot as an attachment
- Bug (user 13:55): quoting a picture whose bubble shows it from data:/blob: (auth-proxied platform media) sent only "> [图片]"; the bot said it could not see the image.
- Fix: botStore.sendMessage converts a data:/blob: quote thumb into an image attachment (quoted-image.<ext>, dataBase64). http thumbs still go as the URL in the quote line. Test build follows this commit.

## 2026-11-26 14:05 upstream PRs opened (user approved 13:52)
- qybaihe/botark #78 (goxf/up-media-blob-preview bd08e81: frame-src blob: + plugins for PDF preview), #79 (goxf/up-hark-connect-button a76c954), #80 (goxf/up-rooms-no-reply b1abf24). All branched from upstream/main 5651f8e, one commit each.
- asks dock (fe82973) not sent: upstream has no Hark asks feature. 5ee706d and the rest of 1060a0d (resend, late-reply watcher, 10-min timeout) stay fork-only.
- No other upstream PRs without explicit instruction.

## 2026-11-26 14:50 links and Hark connect open in a BotArk window first
- User 14:21: GitHub auth finished in the system browser but the chat never reacted; wants in-app first, browser as fallback.
- New `src/main/goxfInApp.ts` + `src/shared/goxfInApp.ts` (IPC `goxf:inapp:open`, bridge `goxfInApp.open({url, accountId?, doneUrlPrefix?, external?})`). Window menu: 后退/前进/刷新/在浏览器打开 (Ctrl+Shift+O)/复制链接/关闭. Partition = the Hark account's (connect flows) or `persist:botark-links` (plain links). Popups stay in the same session.
- Main and pop-out windows: renderer http(s) window.open → in-app window (was shell.openExternal). Link cards and markdown links follow.
- Hark connect card: `HarkConnectButton.tsx` + `lib/harkConnect.ts`. link-sessions → in-app window → closes on return to app.hark.com/settings/connected-accounts → GET /connectors → card shows 「已连接 X ✓」(localStorage `botark:hark-connected-cards`) and sends 「X 已连接好了，继续吧。」 to resume Hark (no known resume API; onConnected.toolUseId is not used). Not connected → 「还没连上。改用浏览器打开」.
- Settings 连接 also uses the in-app window and refreshes after.
- Unverified on device: Google/other OAuth may refuse Electron (use 在浏览器打开).
- 14:45 follow-up: when the auth page goes to the system browser (menu 在浏览器打开 or 改用浏览器打开), `waitForHarkProvider` polls GET /connectors every 5 s for up to 10 min; card shows 「等待浏览器里授权 X…」 + 取消, then 已连接 + continue message as in-app. Settings 连接 refreshes the same way.

## 2026-11-26 15:35 Hark: load earlier messages
- User 15:11: scrolling up stopped at 13:23. Cause: Hark history = first /sync/poll snapshot only (recent stretch).
- Hark web loads older via `GET /api/messages/history?conversationId=&v=2&before=<messageId>&beforeCreatedAt=<ms>` (from user's F12, 15:18). Response shape NOT seen: `parseHarkHistoryPage` accepts records ({messages:{id:m},log}) or a list, optional `data` wrapper; hasMore from hasMore/hasOlder/more else non-empty. Each page is sampled (first 1500 chars) into hark-frames.log as `history-page …` — read it if pages come back empty.
- IPC op `olderHistory`; store `loadOlderHistory(botId)` / `olderHistoryDone`; MessageList shows 「加载更早的消息」 at the top for Hark and auto-loads when scrolled near the top (keeps position).

## 2026-11-26 16:27 — Hark secure_screen asks, live view, stale send-timeout notice
- 1559f1b: 4b90e18 CI fix (harkClient no longer imports harkFrameLog; history page logged from harkIpc as `call /messages/history`).
- 78eca10: Hark asks now come as `displayHint: secure_screen` with `request.screen {components, secret{scope,type: login|one_time_code}}`, `request.site`. harkAsks reads them: login → native form; one_time_code → HarkAskCard.submitCode tries POST /secrets {type:'one_time_code', scope, fields:{code}} → tool-response {secretId}, falls back to the plain code (INFERRED, check hark-frames.log `call /secrets` / `call /messages/tool-response`, outcome only).
- 78eca10: browser panels carry `liveViewUrl` (/api/liveview/view?t=…, token page with X-Frame-Options SAMEORIGIN). main/goxfLiveView.ts strips frame headers for it; CSP frame-src + https://app.hark.com; HarkBrowserCard shows an iframe while live. Panels also carry `phases` (Hark's plan steps) — not used yet.
- 35ee059: 「发送超时…正在等待原发送完成」 cleared when a reply exists after the message (applyError, receiveMessage incl. streamed replies, history merge).
- Test build expected v0.16.0-goxf.dev.35ee059 (~16:47, unconfirmed). Waiting on user tests.
- 16:5x 8c86b9d (dev.8c86b9d published): /secrets rejects one_time_code (400 "cannot be created here"); plain-code tool-response made the agent re-ask. Now POST /one-time-codes (Hark web's oneTimeCodes.create; body INFERRED) → tool-response {secretId}, else {code}. Live view relay returns `event: end` without the Hark cookie → HarkLiveView.tsx uses <webview partition="hark-live:<accountId>">, main (goxfLiveView.ts will-attach-webview) maps it to partitionForAccount, allows only /api/liveview/view?t=; card falls back to screenshot until the page says 'live'. webviewTag enabled on main + pop-out windows.
- 17:0x 3269414: stale Hark asks dropped (older ask per dispatch / request gone). 443b5c2: user asked for ONLY the browser, not Hark's page → card button 「在 Hark 里看/控制」 opens WebSessionPane as a side column (store.webSessionSide) at app.hark.com/project/<id>#botark-browser; main/goxfHarkBrowserOnly.ts injects a script that pins the /api/liveview/view iframe full-view and covers the rest (fallback: newest screenshot img). Selectors inferred; webview live view (8c86b9d) still blank on device.
- 17:10 cacfb5e: user test of 443b5c2 → card live view WORKS (webview in account partition), but Hark-page overlay found no liveview iframe (only screenshot). Replaced: store.harkSideOpen + ChatArea #hark-side-slot right column; HarkBrowserCard portals its own HarkLiveView there (button 「在侧栏看」/「收回侧栏」, card preview drops its stream while docked). goxfHarkBrowserOnly.ts removed. /api/liveview/view is view-only (no input handlers) → no remote control from it.
- 17:15 f806196: parallel Hark browsers — currentHarkBrowser adds browsers[] (2+ running); HarkBrowserCard Switcher tabs (1 · host) on card/side/full; switching resets screenshots.
- 17:17 user verified dev.f806196: side live column + switching between two parallel browsers work ("可以了没有问题").
- 17:27 a1c79d4: log hark-frames-98047eb6c80a.log shows POST /one-time-codes -> {codeId}; code form now sends tool-response value {codeId, secretId} (key inferred). Awaiting user test.
- 17:50 6613e61: Hark add flow starts with chooser (usePlatformLogin CHOOSE_FIRST={'hark'}, LoginWaiting choosing → 在应用内登录 / 系统浏览器 / 粘贴凭据); sidebar 「额度用完」 badge (lib/harkQuota.ts: harkQuotaExhausted + store + 10-min /billing/summary watch per Hark account); F12 on embedded web contents opens detached DevTools (index.ts web-contents-created, f12Handled WeakSet).
- 17:52 61d8726: add flow refuses a Hark account whose authStatus handle matches an existing Hark account (login.fail → platform list error). Existing duplicate "xia chen" must be removed by the user.
- 17:55 3203b11: duplicate logins allowed on all platforms; AddBotDialog shows a yellow warning naming the existing session (handle via adapter.listAccounts, Hark via authStatus). 24091ad: Hark project rename — double-click title / pencil → InlineEdit → PATCH /conversations/:id {title, autoTitle:false} (Hark web conversations.update; field names inferred from create body). Main conversation not renamable.
- 18:03 249dacc: project row button no longer disabled while busy (it swallowed the second click), dblclick on the button opens rename.
- 19:10 设计规范收敛（用户 18:57 批准方案 B）：上游文件不改，goxf-scale.css 无层覆盖把非规范字号/圆角/阴影/杂色映射到档位；`npm run design:check`（scripts/goxf-design-check.mjs，--write 重生成 CSS）+ vitest 守门；合并上游后必跑。fork 自有 19 个文件已改到规范（0874dd0）。规范文档 docs/goxf-design.md；效果图改用真组件截图 `node scripts/goxf-mock.mjs <name>`（src/renderer/src/mock/）。8dddd47 慢代理橙色→attention。v17 托盘效果图已重出，等「开工」。更正：17:51 行重复账号应为仅提醒（3203b11）；24091ad 重命名未先出效果图（流程偏差）。
- 19:25 6e4f386 托盘：main/goxfTray.ts（userData/goxf-tray.json closeBehavior tray|quit，默认 tray；托盘菜单 打开/退出；单击显隐；首次关闭系统通知），设置行 GoxfTrayRow（Mac 不显示），按 v17 开工。未在设备验证。
- 19:30 dd6e673 托盘修复：build/ 不进安装包，图标为空→没建托盘→关闭直接退出。改用 ?asset 打包图标；仍无图标时改为最小化。
- 19:28 ddbde17 托盘图标去掉 Mac 透明边（build/tray-icon.png），16/24/32 多倍图；动 build/ 走完整打包。
- 2026-11-27 11:32 c900827 Hark：只留实时状态，删掉仅 narration 的「Agent Activity」卡（historyNormalizers.ts）。用户 11:27 原话「我只需要下面那条实时状态就行」。
- 11:41 e422b28 Hark 项目删除即时消失（乐观隐藏，失败恢复）。
- 11:45 eb59b00 Hark 登录 ask 只填密码即可提交（loginReady），Hark /secrets 是否接受无用户名未验证。
- 16:15 fc4a69b 「已送达但没收到回复」误报：Hark 一次回复同时回答连发的两条，旧逻辑只清最新一条。clearNoReplyFlag 改为清上次回复以来所有用户消息；applyReceipt 若之后已有回复则不标 no-reply。

## 2026-11-27 17:30 合并上游 v0.16.1（5b8c6be）
- 上游新增：#84 会话内搜索（⌘F，TranscriptSearchBar）+ 本地导出；#85 「/」复用提示词（promptStore、PromptSlashMenu、PromptLibraryDialog）。我们的 #78/#79/#80 已被上游合并，冲突处保留 fork 版本（应用内打开连接、MessageBubble 胶囊样式、rooms 失败挂在消息下、无全局 error bar）。
- Muse 文件（quota.ts、QuotaSection.tsx）整份取上游。version 0.16.1，goxfBuild 14。
- ChatHeader 新增 showTranscriptSearch（分屏 compact 时隐藏按钮）；RoomView 消息同时带 data-room-message 与 data-room-message-id。
- rooms.test 两条改为断言无 errors.room（fork 行为）。src/main/mcp/hub.test 在负载下偶发 3 失败，单跑通过。

## 2026-11-27 17:45 合并上游 v0.17.0（29bdaae）
- 上游 #86：原生 Google Gemini 账号 + 流式对话（src/main/gemini、adapters/gemini、components/gemini）。version 0.17.0，goxfBuild 15。
- 5 处冲突：ChatHeader（只加 Gemini 新会话，Grok 已有）、mobileSyncBridge（先跳过 gemini，再保留 fork 的 approvals 预推）、botStore（startHarkDraft + Gemini 会话三方法并存）、botStoreSessions.test（两条测试都保留）。测试：renderer/shared/adapters 492、main 523 全过；design:check OK。

## 2026-11-27 17:43 任务看板「等你处理」误报（d8bd1dd）
- 原因：harkSubtasks.deriveTasks 把 Hark request state=open 全当「等你处理」。Hark 在正式答复前一直 open，即便工作已转到后续消息。
- 现在：只有 awaitsPerson（或 input/await 状态、未完成的 ask）才进等你处理；被后续 followsUp/lineage 接续、或有 doneTitle 的 open 算完成；其余 open 算进行中，30 分钟无活动转完成。

## 2026-11-27 17:52 侧栏「进行中」蓝点（60f2987）
- 头像右下角蓝点原来只看账号状态（busy），Hark 干活时账号仍 online 所以不亮。BotListItem 现在 isWorking 时把 online 当 busy 传给 BotAvatar，所有在干活的会话都亮脉冲蓝点。没加新样式（v18 右侧圆点方案已放弃）。

## 2026-11-27 18:14 状态点描边 + 完成改绿（2afda6c，v19）
- 用户：点尺寸不变，加跟头像分开的描边；颜色要符合状态。头像状态点描边颜色 = 行底色（普通/悬停/菜单打开/选中/置顶卡片，用 --goxf-row-bg + color-mix），done（做完没看）= 绿色 status-online：头像右下角 + 右列 + 绿字。原 done 点在右上角改到右下角统一。design-check 加了一个例外（ring-[color:var(--goxf-row-bg…)]）。mock: src/renderer/src/mock/mocks/v19-status-dot.tsx。测试包 v0.17.0-goxf.dev.2afda6c，待用户试。

## 2026-11-27 18:30 更新走代理池（208fad2）+ 订阅代理提案
- goxfUpdater：updaterFetch 先走代理池里测速最快的条目（accountProxy.updaterPoolProxy，内存分区 goxf-updater），网络失败或池空时回退系统网络。测试包 v0.17.0-goxf.dev.208fad2，待用户试。
- 用户问订阅链接：现在只支持 HTTP/HTTPS/SOCKS5。用户要参考 jlcodes99/cockpit-tools 的 Codex 代理（Mihomo 不内置，用户下载或本地导入）。已发提案：内核卡 + 订阅节点进代理池（本机 Mihomo 端口），第一版 = 内核安装/订阅导入/选节点/测延迟，效果图约 30 分钟，开工约 6 小时。等用户回复。2026-11-27 18:32 用户：已联系作者，可直接移植需要的代码（Rust → TS 翻译）。

## 2026-11-27 18:56 v20 代理池订阅（Mihomo 内核用户自装）（e535655）
- 用户 18:36「开工」。测试包 v0.17.0-goxf.dev.e535655（fast 补丁包，https://github.com/GOXF/botark/releases/tag/v0.17.0-goxf.dev.e535655），待用户试。
- 新文件：main/goxfSubParse.ts（订阅解析：Clash/Mihomo YAML、Base64、ss/vmess/trojan/vless/hysteria2/hy2/tuic/http/socks 链接 → 原生 Mihomo 节点；移植自 cockpit-tools，输出不含密钥的错误码）、goxfMihomoConfig.ts（每个池条目一份配置：127.0.0.1 mixed + 随机账号密码、回环 controller + 随机 secret、全部改名 n0/g0、只有 MATCH，DIRECT 永远剔除）、goxfMihomoAssets.ts（锁定 v1.19.33 官方资产 + SHA-256，zip/gz 解包）、goxfMihomo.ts（安装到 userData/mihomo/bin、进程管理、自动重启 3 次/2 分钟、延迟测试进程闲置 3 分钟关、退出全杀）、goxfProxySubs.ts（订阅存储 userData/goxf-proxy-subs.json safeStorage 加密、IPC、6 小时自动刷新）、goxfPoolFetch.ts（先代理池后系统网络）、shared/goxfProxySubs.ts、renderer settings/GoxfProxySubs.tsx。
- accountProxy.ts（GOXF 标注）：MuseProxyConfig.via = 由该池条目的 Mihomo 提供；ensureRuntime 在 resolvePartitionProxyRules / loadAccount*Url / createProxyAgent / 测试前启动进程，起不来就抛错 → 分区走阻断规则，绝不直连。渲染层存的 via 一律丢弃。启动时端口被占的条目自动换端口并改写绑定账号。池列表多了 sub {name, protocol, source, group}。
- 绑定是快照：刷新/删除订阅不改池里已有条目。skip-cert-verify 节点加入前要确认（Dialog），main 也强制。
- 配置文件：owner-only 临时文件，Mihomo 读完即删（Windows 环境变量 32K 上限，没用 CLASH_CONFIG_STRING）。
- 沙箱验证：arm64 真内核 `mihomo -t` 通过生成的配置；真进程端到端（安装官方包→认证 socks5h 出网 204→错密码被拒→/delay→停止端口释放），见 src/main/goxfMihomo.test.ts（MIHOMO_ARCHIVE=… 才跑）。
- 未在设备上验证：Windows 上下载/解压/启动、杀毒拦截、Chromium 分区经 bridge 走订阅节点、真实机场订阅（只测了样例）、select 分组无法在界面切换当前节点（默认第一个）、自动刷新只在应用开着时跑。效果图：真组件截图 mock `v20-proxy-sub-real`。

## 2026-11-27 19:10 内核跟最新版、看板手动状态
- a82e4fd：Mihomo 下载取官方 latest release（GitHub asset digest 校验，API 不通回退 1.19.33），装了旧版显示「更新到 vX」；本地导入接受任意版本的官方文件名。测试包 dev.b8c528b。
- 用户否决「24 小时自动算完成」（fb845f9），已在 b8c528b 撤回。用户要自己决定卡片状态：v21 效果图（拖到任意列、右键/⋯「标为…」、右下角「手动」、「恢复自动」，只存本地）已发，等开工（约 2 小时）。
- 9081321 复制图片走 main 取图（预签名链接无 CORS），未实测。

## 2026-11-27 19:25 v21 看板手动状态（60e2fb8）
- 用户 19:19「开工」。测试包 v0.17.0-goxf.dev.60e2fb8（fast 补丁包，https://github.com/GOXF/botark/releases/tag/v0.17.0-goxf.dev.60e2fb8），待用户试。
- BoardView：每张卡片（Hark 任务卡 + 普通卡）套 BoardCardShell：原生 HTML5 拖到别的列（目标列 bg-accent-50 + ring，原位虚线占位，拖影 rotate-1 + shadow-float，setDragImage 用克隆）；右键或悬停 ⋯ 打开 Menu「标为…」四状态（当前打勾）+「恢复自动」（仅手动时可点）；手动卡右下角「手动」。没加拖拽库。
- store/boardOverrideStore.ts：zustand persist，localStorage `botark-board-overrides-v1`，key = Hark `${projectKey}:${taskId}`（projectKey = botId|accountId|conversationId）、普通卡 `b:<botId>` / `r:<roomId>`。无过期、无自动规则、不写 Hark。lib/boardStatus.ts 加 effectiveColumn / sanitizeOverrides。列计数、来源 chip 计数、刚完成一天折叠都按生效列。手动设到某列的空闲普通卡也会显示。
- 测试：store/boardOverrideStore.test.ts；renderer 全过，design:check OK。真界面 mock `v21-board-drag-real`（假 Hark bridge），playwright 实测拖放、右键菜单、恢复自动都改对了 localStorage。
- 未验证：Windows/Electron 里真实拖影样子（headless 不画拖影）、触控板拖动、键盘 ContextMenu 键打开菜单位置；任务消失后 override 不清理（按要求不过期）。

## 2026-11-28 16:30 北京 合并 #10、#9（goxf/portable 4cc0510，测试版 v0.17.0-goxf.dev.4cc0510）
- #10：概览「协作调度」固定第一栏（Section `pinned`）；Muse 额度 `action_not_found` 时提示「Muse 改版了，暂时读不到额度」。
- #9：普通群「调度」新增「群管理员」（`CollabRoom.adminScope='room'`，`isGlobalAdmin()` 区分全局管理员调度）；管理员每轮提示词附成员状态（`rooms/adminContext.ts`）。
- 遗留：Muse 额度根因（muse.ai 改版，`fetchSubscriptionAction` 409）待用户给新 Next-Action id 后改 `src/main/muse-native/quota.ts`；群管理员在成员列表暂无标记；`roomStore.ts` 待拆。

## 2026-11-28 16:46 北京 合并 #11、#12（goxf/portable c4fb495，测试版 v0.17.0-goxf.dev.c4fb495）
- #11：Muse 额度 action id 换 `406cd444…9499`（旧 id 留第二候选）；探测跟进只写文件名的懒加载 chunk。
- #12：Hark 额度重置时间按 `(UTC+08:00)` 解析（`lib/harkTime.ts`）。
- 遗留：合并后经用户同意，在开发机单独目录验 Muse 额度；quota.ts 457 行待拆。

## 2026-11-28 17:40 北京 v22 拖动调整分组顺序（e6ac4ec）
- 用户 17:28「开工」。测试包 v0.17.0-goxf.dev.e6ac4ec（https://github.com/GOXF/botark/releases/tag/v0.17.0-goxf.dev.e6ac4ec），待用户试。
- store `reorderGroup(groupId, beforeGroupId|null)`（botStore.ts，测试 store/reorderGroup.test.ts）；顺序就是 `groups` 数组，跟原来一样经 `bothub-workspace-v1` 持久化。
- SectionHeader 拆到 sidebar/SectionHeader.tsx：整行可拖（重命名时不可拖），悬停左侧出 GripVertical（滚动区 `-ml-2 pl-2` 腾位置，标题不挪）；拖影 = 克隆标题（opacity-90 + shadow-float）；原位 opacity-40；插入线 bg-accent-600。MIME `application/x-botark-group`，与 bot 行拖动（BOT_DRAG_MIME）互不干扰。⋯ 菜单加「上移/下移」（两端置灰）。
- 管理分组弹窗：只有左侧抓手可拖（输入框照常选字），描述改为「按住左侧抓手拖动调整顺序。」。
- playwright 在 web 构建上实测：拖动排序、拖到末尾、菜单上移/下移、bot 行跨分组拖 + 拖到标题、刷新后顺序保留、弹窗拖动。截图 work/mock/v22-real-light/dark.png。
- 未验证：Electron/Windows 真实拖影样子（headless 不画拖影）；折叠的图标侧栏没改；弹窗拖动时其余行不让位（只有插入线），与效果图有差。

## 2026-11-28 17:55 北京 群聊去掉 6 人上限（260c26d）
- 用户 17:51 同意（改行为，不出效果图）。测试包 v0.17.0-goxf.dev.260c26d（https://github.com/GOXF/botark/releases/tag/v0.17.0-goxf.dev.260c26d），待用户试。
- roomStore：新建只保留至少 2 人（「请至少选择 2 位成员」）；addMemberToRoom / 转移成员不再判 6 人。RoomView 选人去掉 6 人封顶（标题「至少选择 2 位成员 · 已选 N」）；Inspector「添加成员」按钮、侧栏菜单、转移目标「已满 6 人」都去掉。管理员调度不变。不加设置项。
- 测试：groupAdmin.test.ts 加「6 人群加第 7 人」；renderer 全过，两份 tsc、design:check OK。
- mock `v23-room-cap`（可调上限方案）已否决，按原样留在 mock 注册表。
- 未验证：真界面选 7 人建群/加第 8 人（web 构建里需 7 个在线 Bot，没跑 playwright）；成员多时群聊头像堆、成员列表、调度提示词长度的观感。

## 2026-11-29 01:00 北京
- 已合并 #13（6a38d4b）：Bot 概览勾选框改为「设为全局管理员（管全部 Bot）」，下方一行指向群里的「群管理员」。
- 已合并 #14（76769bb，merge 提交，保留上游历史）：同步上游 v0.17.1（多语言）。版本 0.17.1 / goxfBuild 15。冲突 90 处：功能以我们为准，上游给了英文的文字换成 desktopCopy(中, 英)，我们独有的文字仍是中文；默认语言保持中文。
- main 镜像已更新到上游 ecbe7c5。
- 遗留：英文界面下我们独有文字未翻译；Muse 额度真机验证方式待用户选。

## 2026-11-29 11:00 北京
- 已合并 #15（f828af8）：Hark 后台工作时聊天底部显示状态。原因：旁白 `{line, visible, answered:true}` 被丢弃。另以侧栏「工作中」兜底显示「后台工作中…」。新文件 `useHarkChatLive.ts`、`HarkWorkBadge.tsx`。
- 测试版 v0.17.1-goxf.dev.f828af8（已出包）。未真机验证。

### 2026-11-29 11:45 北京
- 已合并 #16（c188dbe，squash）：群聊显示成员实时状态。中间气泡显示已写内容 + 实时一行；顶部「@名字 · 正在…」；右侧成员状态标签（同任务板 classifyBot）+ 在做什么，标题「N 位在忙」。新文件 `rooms/roomLive.ts`、`memberStatus.ts`、`RoomMemberStatus.tsx`、`RoomLiveBubble.tsx`。
- 测试版 v0.17.1-goxf.dev.c188dbe（构建中）。未真机验证。
- 未确认：无 sessionId 的 activity 算到该账号，同账号同时在别处跑时可能串行。
- 待拆：RoomView 1337、roomStore 1185、RoomInspectorPanel 475 行。

### 2026-11-29 12:20 北京
- 已合并 #17（7c887dc，squash）：群聊回复多条分开认 [HANDOFF]/[FINAL]（新 `rooms/replyParts.ts`，去重已发内容）；迟到回复照常分类、派单（`continueWithLatePost` + `submitBrief({continueFrom})`）；Hark 成员回复超时 30 分钟。v25 效果图入库；v24 效果图去掉示例账号名。
- 测试版 v0.17.1-goxf.dev.7c887dc。未真机。
- 进行中：#18 重构 + 四路补齐协作功能（见各草稿 PR）。缺口清单在项目私有笔记。

### 2026-11-29 13:00 北京 · 协作补齐会话功能（25 项）
- 依次 squash 合并：#18 重构（75f01e8，RoomView 拆出 RoomCreate/RoomTranscript；代理测试改用 1 号端口修 CI 偶发 407）→ #20 成员动态条/需要你卡/审批卡/Hark 状态行/浏览器卡挪底部 dock（69315e5）→ #21 新消息提示/长回复折叠/右侧阅读/分页/日期线/思考提示（dfe43a2）→ #22 重试/任意附件/草稿保留/右键菜单/表情/分享页/掉线提示，输入框拆到 RoomComposer（be5aed6）→ #19 选项按钮/富组件/Grok 表单卡（d0ebffb）。
- 门槛：typecheck、vitest 1117 通过、build 通过。测试版 v0.17.1-goxf.dev.d0ebffb。未真机。
- 未确认：输入框上方 dock + 掉线提示叠起来的高度；翻页后最上方多一条日期线；人发图片点开放大（RoomPictures 已被 RoomAttachments 取代）未验；同一成员「重试」出现两处；管理员群里点选项会先交给管理员；Grok 表单提交后不自动跟一轮。
- 待拆：roomStore.ts 1233 行、RoomInspectorPanel.tsx 472 行。

### 2026-11-29 13:25 北京
- 已合并 #23（2496c0c，squash）：群聊 Hark 成员回 403 forbidden 时自动清掉旧项目、新开项目重发一次（`isHarkForbidden`，不占轮数）；main/hark/harkIpc 把 Hark 接口错误写进 perf.log（`hark-api <op> <状态码> <返回前 300 字>`，验证码/密钥/工具回复不记）。
- 测试版 v0.17.1-goxf.dev.2496c0c。未真机。forbidden 真实原因待下次出现时看 perf.log。

### 2026-11-29 15:40 北京
- 已依次 squash 合并：#24 80f0d0e（侧栏拖动：边缘滚动、插入线、拖影、折叠组悬停展开）、#25 6f8e3e3（群聊头像统一为首位成员+人数角标）、#26 d2ecffd（去掉成员动态条；Hark 成员轮次外的回复边写边显示；其他项目的新回复贴进群，标「来自项目」，localOnly 不同步 Slack）、#27 ce18c21（长回复开头留气泡，长文进文章卡，`lib/replySplit.ts`）、#28 59e2a98（`harkTurnBusy` 认 narrationWorking/activeWork；尾随空闲 45s；waitForTail 静默 5s）。
- 合并后 typecheck、renderer 465 测试通过。测试版 v0.17.1-goxf.dev.59e2a98。均未真机。
- 未确认：一对一「等待任务完成」最多多留约 45s；#26 贴入消息进入后续轮次上下文；群聊关闭期间的其他项目回复不补贴；#27 开头 >400 字时仍按旧规则。
- 待拆：roomStore.ts、RoomInspectorPanel.tsx、MessageBubble.tsx。

### 2026-11-29 16:40 北京
- 已合并 #29（3dbbdf9，squash）：代理池订阅 http:// 地址弹确认后可导入（`HTTP_APPROVAL_NEEDED`，刷新时 http 源自动放行；https 仍拒绝被重定向到 http）；下载超时 20→60 秒，失败重试一次，报错提示可粘贴节点链接。
- 测试版 v0.17.1-goxf.dev.3dbbdf9。未真机。
- 另：Muse 新建会话报 `invalid session origin or lifecycle`（startSession 发空 params，上游 v0.17.1 也一样）；Hark 不能访问 muse.ai，等用户抓 session/start 请求体再改 `museSessionManager.ts`。

### 2026-11-29 16:50 北京
- 已合并 #30（e72e15b，squash）：Muse 新建会话不再调 session.start（空参数报 invalid session origin or lifecycle），startSession 本地 randomUUID，首条 chat.stream 创建（用户网页抓包确认）；session.rename 只发 {session_id,title}（≤200 字）；右侧「会话」双击标题/按钮原地重命名（InlineEdit，乐观更新），同 Hark 项目。
- 测试版 v0.17.1-goxf.dev.e72e15b。未真机。
- 未确认：草稿会话发首条前不在列表；hook（DOM 回退）模式不能发到指定 session。


### 2026-11-29 17:05 北京
- 采用通用对接规范：handoff.md 改名为 log.md；新增 AGENTS.md、handoff/state.md、handoff/decisions.md、skills/（capsule-overrides、ui-mock、sync-upstream、release）。

### 2026-11-29 17:12 北京
- 已合并 #31（fb3dfba，squash，[skip ci] 不出包）：采用通用对接规范（AGENTS.md、handoff/state|decisions|log、skills/）。同时合并 GOXF/douyin-console#353、GOXF/feige-qwen-bot#29（同一规范）。服务器 /root/ops 已建体系入口。

- 2026-11-30 22:30 北京：合并 #37（b8d44cb，同步上游 v0.18.0）、#38（73446a3，便携版改用上游 + BotArk-Data→BotArkData 迁移）。门槛：typecheck 0；vitest main 604 过、renderer 601 过（hub.test 满载超时，单跑 12/12）；design:check OK；build 0。未真机。负责：Hark/GOXF。

- 2026-11-30 23:50 北京：合并 #34（6be024e，先合入 portable 无冲突）、#39（db435aa）。门槛：#34 typecheck 0、vitest main 609 过（分批）、renderer 601 过、design:check 0、build 0；#39 typecheck 0、vitest renderer 605 过、main 608 过、design:check 0、build 0；合并前 #39 叠 #34 typecheck 0。用户确认旧版自更新到 0.18.0 后账号会话还在。负责：Hark/GOXF。

- 2026-12-01 11:05 北京：合并 #40（d6494b7）：消息右键菜单锚点 createPortal 到 body，修 #39 content-visibility 导致菜单跑到右下。门槛：typecheck 0、vitest renderer 605 过、design:check 0、build 0。未真机。负责：Hark/GOXF。

- 2026-12-01 12:10 北京：合并 #41（1dbdcfc，squash）：代理池分三步 + 软件默认代理（默认跟随系统）+ 订阅下载超时拆分。门槛：typecheck 0；vitest 全量 1222 过 3 跳过（首跑 2 个偶发失败，重跑全过）；新测 goxfDefaultProxy.test.ts 8 过；design:check OK；build 0；CI 三项通过。未真机。负责：Hark/GOXF。

- 2026-12-01 13:30 北京 · Hark/fulsome_smile.3b · 合并 #42（441b55a）upload-artifact 升 v7，CI 全绿。

- 2026-12-01 16:00 北京 · Hark/GOXF · 合并 #43–#48（1085c2d、beb3902、2dd05d4、ec5f827、c4a9a93、23ea400），每个合并前 merge-check 通过。#47、#48 因前序合并冲突重整到新主线后重跑门槛：#47 typecheck 0、vitest 1236 过、design:check 0、fixture 4/4；#48 typecheck 0、vitest 1244 过、design:check 0、fixture 5/5。ci.yml PR 检查只打 Windows。未真机。

- 2026-12-01 17:35 北京 · Hark/GOXF · 合并 #49（93671a6，squash）：群聊「谁来答」总控、备用总控与原因行。门槛：typecheck 0；vitest 1259 过 3 跳过；design:check 0；build 0；fixture 9/9。未真机。下一步第 2 步简短回复、第 3 步界面先出效果图。
- 2026-12-02 12:00 北京 · Hark/fulsome_smile.3b · 合并 #52（f18c639）更新卡透明浮层、#53（98fbb12）项目行悬停图标浮层；merge-check 全绿，未真机验证。
- 2026-12-03 北京 · #54 合并（9d6c160）：Hark 额度面板每分钟及每次回复后刷新，失败显示「刷新失败」。未真机。

- 2026-12-03 11:21 北京 · 合并 #59 fix(proxy-pool)：修复代理池页 React #310（提前 return 后调用 hook），新增 hooksOrder 守卫测试。测试版 dev.dbe74c1（CI 出包中，未真机验）。

- 2026-12-03 12:35 北京 · 按序合并 #57（存储下沉主进程）、#55（并行/评审/接力+界面）、#58（群背景/角色/技能/新话题+界面）。#55、#58 合并前各自合进新主线解冲突，全量 vitest 通过、CI 两项绿。测试版 dev.34d2dd9（出包中，未真机验）。

- 2026-12-03 14:29 北京 · 合并 #56（外部 API/本地 CLI 成员+界面）。测试版 dev.564d765（出包中，未真机验）。群聊五项升级全部合完。

- 2026-12-03 16:56 北京 · 合并 #60（更新检查：代理池选节点 4s 超时、直连兜底、检查写 update.log）。测试版 dev.4db2f8f（CI success）。98fbb12 自身卡在检查，需手动解压补丁升级。

- 2026-12-04 10:45 北京 · #63 合并（bf95e84）：Hark 钥匙卡片按表单字段名（value）存保险库，接口 GET /secrets/screen、POST /secrets。vitest 11 过、typecheck 0，未真机。下一步：测试版里保存一次 Server酱 SendKey 确认。

- 2026-12-04 13:35 北京 · 合并 #64（v38 方案 A 文件卡按类型 + 全屏/系统打开 + 回复去气泡；补 CSV/JSON/程序类型）。门槛全过，测试版 dev.1508f86（出包中，未真机验）。

- 2026-12-04 14:40 北京 · 合并 #65（32458ab）：检查更新没反应——更新器只发给 BrowserWindow，#52 的浮层收不到。门槛全过。#52 之后的版本需手动覆盖一次补丁。

- 2026-12-06 14:10 北京 · 合并 #87（Hark）：安卓 P0，CI 出 APK + 包名 com.goxf.botark + App 内检查更新。PR 检查 Android 3m4s、Typecheck、Windows 打包全绿。未真机。

- 2026-12-06 14:20 北京 · 合并 #80、#81、#82（Hark/snidest.onerous.1n）：CodexHost 借鉴第一批（接力打包、静默+谁在忙、代次作废迟到回复）。#81 rebase 解 roomWorkflow.ts / roomWorkflowRun.ts 冲突后重跑门槛：typecheck 0、vitest 0（206 文件 1547 过）、build 0；#82 rebase 后 vitest 0（207 文件 1555 过）、build 0；三个 PR CI 全绿后经 merge.py 合并。未真机。

- 2026-12-06 14:58 北京 #89 合并 5392873：假平台验收 #80–#82 通过；修驱动连错窗口、默认调度静默会让整轮无人答。

- 2026-12-06 15:15 北京 #90 合并 0c3c6d1：修 network 错误吞掉额度原话；谁来答 5 剧本跟上 #70，fixture 14/14。

- 2026-12-06 17:50 北京 #88 合并 277a144：安卓手机端补齐桌面功能（P1）。用户说合。未真机。

- 2026-12-06 18:05 北京 #92 合并 b1b64c1：安卓第一批 6 项。CI 47635590983 全绿。未真机。

- 2026-12-06 21:20 北京 #95 合并 066ca42：Tailscale + 服务器中转（证书校验、只锁 /pair 限速）。用户说合。CI 47653576738 绿。未真机。

- 2026-12-06 22:15 北京 #93 合并 7269fd6：安卓第二批 4 项。用户说合。Windows 包 job 首跑两个测试超时（goxfUpdateHelper、geminiStore，与改动无关），重跑通过。未真机。
- 2026-12-07 10:50 北京 · #99 合并（213e655）：同步上游 v0.19.0（工作台画布、群聊目标任务条、MCP Windows 路径）。CI 全绿；本机 typecheck 0，全量 vitest 仅 hub.test 偶发超时。未真机。下一步：测试版真机看画布、任务条。
- 2026-12-07 11:45 北京 · #100 合并：工作台快速下达接收方、产物作者筛选改用设计规范 Select，按侧栏分组（置顶→分组→未分组→群聊/其他），作者显示 Bot 当前名字；未真机。主线 213e655 安卓构建拉 Kotlin 插件失败，重跑后绿。
- 2026-12-07 12:25 北京 · #94 合并（8f5301e）：安卓第三批，手机切换历史会话（电脑不跟着切，标「手机在看」）、选项整行按钮、确认卡 允许一次/总是允许/拒绝，两端先到先得幂等；能力标记 sessions-widgets，旧端兼容。合并前与 v0.19.0 同步解 mock 注册冲突（db09752），CI 全绿。未真机。取舍：手机看历史会话只读；「手机在看」只加 Muse/Hermes。测试版 dev.8f5301e。
- 2026-12-07 15:06 北京 · #96 合并（9dd7e71）：安卓第四批 MCP 控制入口。电脑「手机同步」页加 MCP 控制卡，/mcp 挂手机同步端口（直连/Tailscale/中转同路径）；只读/可发消息+每条先问我；手机只能关和降权（服务端 403 校验）；发送确认两端先到先得、2 分钟自动拒绝、30 分钟免问；换口令旧口令被拒；来源行「经 X（MCP）」；修深色 SwitchPill 关闭态。合并前与 #98、#101–#103 解 mock 冲突。CI 全绿。未真机。
- 2026-12-09 12:05 北京 · 网站上线 https://goxf.github.io/botark/ ：Pages 来源设为 GitHub Actions（网页设置，PAT 无 Pages 权限）；#114 触发分支 main→goxf/portable；#115 修主线：pages.yml 的仓库判断放行 GOXF/botark。下载链接仍指向上游 releases，待定。
- 2026-12-14 17:43 北京 · #120 合并（1e2996e，merge）：同步上游 v0.21.0（5ec2422），解 40 个冲突文件保留自用功能；安卓补两处（b448bcd 群聊页导入/MobileSendCommand，5d14399 协议测试按自用版认识 Gemini）。本机 typecheck/vitest 2090 过/build/design:check 全绿，CI 全绿。用户说「合并」。取代 #117、#119（已关）。未真机：分片存储旧数据升级、安卓增量同步、Hark 群聊 12 分钟以上不超时。
- 2026-12-14 18:14 北京 · #121 合并（squash）：sync-upstream.yml 加 GH_REPO=github.repository，修冲突时 createIssue「Resource not accessible by integration」（gh 默认用了名叫 upstream 的远端＝上游仓库）。不需要 SYNC_PAT。用户说「合并#121」。CI 全绿。
- 2026-12-18 19:36 北京 · #125 合并（merge，1fc35d1）：同步上游 v0.22.0（d45490e，18 提交），冲突 32 个文件；本地 typecheck 0、vitest 2290 通过/4 跳过、electron-vite build 0、design:check OK；CI 7 项全绿。用户原话「合并 #125，发便携测试版」。关 Issue #124。未真机。
