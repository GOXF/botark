> 基线：goxf/portable `ce363a3`（2026-12-06）。来源：参考项目 BytePioneer-AI/codex-host（LGPL-3.0，v0.36.0，2026-12-06 分析，服务器 ref show codex-host），只借思路、不搬代码。
> 接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动加 `npm run design:check`，并先出效果图（skills/ui-mock），用户说「开工」才写。
> 负责人：待认领（用户 2026-12-06 指定交给其他 AI）。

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
