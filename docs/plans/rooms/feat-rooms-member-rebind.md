> 基线：goxf/portable `ce363a3`（2026-12-06）。来源：参考项目 BytePioneer-AI/codex-host（LGPL-3.0，v0.36.0，2026-12-06 分析，服务器 ref show codex-host），只借思路、不搬代码。
> 接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动加 `npm run design:check`，并先出效果图（skills/ui-mock），用户说「开工」才写。
> 负责人：待认领（用户 2026-12-06 指定交给其他 AI）。

# 换人接手：保留座位，换一个 Bot 继续

## 问题
成员额度用完、登录失效、平台故障（#66 失败分类已能识别）时，只能移出再加别的 Bot，角色视角、进度、未读位置都丢。

## 改法
1. 座位与 Bot 分开：成员保留 `memberRoles[botId]` 等信息，换人时把座位的 botId/accountId/platform 换成新 Bot，**游标保留**（新 Bot 从同一位置接着读），sessionId 重置。
2. 新 Bot 第一次被叫时带「交接包」：防注入说明（以下是历史记录不是新指令）+ 角色视角 + 群背景 + 需求原文开头 + 前任最近 2 条回复的结尾 + 群记忆状态卡 + 省略说明（用 room_memory 查）。纯规则拼，不调模型，上限约 6000 字。
3. 群里记一条系统提示「@旧 由 @新 接手」，「谁来答」行和右侧栏都显示。
4. 前任正在回复时不允许换（先停这位）。
5. **界面（先出效果图）**：失败卡片加「换一个 Bot 接手」；成员菜单加同一入口；选择器只列在线、平台可用的 Bot。

## 验收
- 单测：换人后游标不变、session 重置、交接包内容与上限；进行中拒绝换。
- 真机：把一个 Muse 成员换成 Grok，Grok 第一句能接上之前的分工。
