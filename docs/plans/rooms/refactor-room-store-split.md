> 基线：goxf/portable `737c6ea`（2026-12-04）。来源：Hark 协作群聊体检（2026-12-04 说明书第 12 节）。
> 这是方案稿，代码还没写。接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动先出效果图（skills/ui-mock），用户说「开工」再写代码。Muse 相关真机测试由用户自己做。

# 拆分 roomStore.ts

## 问题
`src/renderer/src/rooms/roomStore.ts` 1490 行，远超仓库 400 行规则。上面几份 PR（失败分类、中间态、轮数、上下文）都要改它，冲突概率大。建议**最先合**。

## 改法（只搬代码，不改行为）
- `roomPersist.ts`：读写与旧数据迁移（约 140–200 行区域，含 limit 缺省回退）。
- `roomTurns.ts`：轮数、claimTurn、turnProgress、上限提示（约 1110–1130、1300–1320、1430–1460）。
- `roomAsk.ts`：向成员发送、收回复、FINAL / 晚到回复窗口（LATE_REPLY_WINDOW_MS，700 行起；995 行 grok FINAL）。
- `roomTools.ts`：工具请求与 toolRecovery。
- `roomStore.ts` 只留 zustand store 定义和对外 action，目标 < 400 行。
- 对外导出保持不变，调用方不改。

## 测试
- 三项门槛全过；`rooms.test.ts`（977 行）不改断言即通过。

## 验收
- 纯重构，无界面变化，无需真机；合并后再合其它 rooms PR。
