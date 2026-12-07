> 基线：goxf/portable `e52f706`。来源：Tigerose 作者的文章《最近很火的 Orca 多 Agent 协同，几个月前我已经在 Tigerose 里跑通了》（2026-12-07 分析，github.com/Kz-Aven/Tigerose），只借思路，没有看也没有搬它的代码。
> 这是方案稿，代码还没写。接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动先出效果图（skills/ui-mock），用户说「开工」再写代码。Muse 相关真机测试由用户自己做。

# 成员不发客套话和进度帖

## 文章里的做法
Tigerose 和 Orca 都把助理之间的消息分成两种：要对方补材料、拍板的才唤醒对方；「我正在查第二张表」这类进度只记账不唤醒；并且明令禁止「收到」「好的谢谢」这种没内容的回复，防止两个助理互相客气、白白耗额度。

## BotArk 已经有的（不重做）
- 显式交接：`[HANDOFF] ["botId"]` 首行（`model.ts` `explicitHandoff`），提示词里已经教了。
- 致谢不派人：`thanksOrCourtesy`、`completedWork` 让「@A 谢谢」「@A 已完成」不触发下一棒（`directHandoff`）。
- 占位话不入群：#67 `transientReply.ts` 去掉「正在思考」「请稍候」这类整条占位话。
- 评审不通过返工：`roomWorkflow.ts` 已有「结论：通过 / 不通过」和 `REVIEW_REPAIR_MAX = 2`。
- 自动来回上限：#69 `roundCap.ts`。

## 还缺的
1. 提示词里没有「别发客套话」。成员仍会发「收到，谢谢 @A」「好的，我来看看」，它们照样进群、进其他成员的上下文，接力里还占一棒。
2. `transientReply` 只认平台的生成占位话，认不出成员自己写的「收到」「好的」「👍」「OK」和短进度句「我先查一下，稍后回复」。

## 改法
1. **提示词加一条 `COURTESY_RULE`**（中文，和 #97 的 `SHORT_REPLY_RULE`、`CREDIT_RULE` 放一起）：
   「不要发只有『收到』『好的』『谢谢』这类没有内容的回复；也不要先发『我先查一下』这种进度说明，做完再一次性回复。」
   - 普通成员每一轮都带；总控座位提示词（`seatPrompt`）加同样一句。
   - `plainAssistant`（Hark 等不认群框架的平台）照 #97 不加。
2. **新增 `courtesyOnly(text)` 识别**（新文件 `rooms/courtesyReply.ts`，写法照 `transientReply.ts`）：去掉 @成员名、`[FINAL]`、标点和表情后，剩下的字很短（暂定 ≤ 12 字）且全部是客套词或进度词，才算整条是客套。词库起步：收到、好的、好、嗯、OK、ok、谢谢、感谢、多谢、明白、了解、没问题、我先看看、我先查一下、稍后回复、马上、👍、🙏；英文 got it、thanks、sure、on it、will do。
   - 命中的回复：不派人、不当 [FINAL]、不进其他成员的上下文、不计入 #69 自动来回次数；接力里不算一棒，直接轮到下一位。
   - 「好的，结论是……」「收到，以下是三点意见」这种后面有内容的不算。
3. **群里怎么显示**，两种做法任选，请用户定：
   - A（推荐先做，不动界面）：和 #67 占位话一样整条不入群，只在调试日志里记一行。
   - B（用户 2026-12-07 选这个，先出效果图）：在群里折成一行 12px 灰字「Dot 回了：收到，谢谢 @Grok 👍 · 没有派人」，悬停说明「只有客套话：没有派人，也不进其他成员的上下文」。样式照 #71 `RoomMemoryQueryLine`。效果图：mock `v39-room-courtesy`（`node scripts/goxf-mock.mjs v39-room-courtesy`）。

## 不做的
- 「进度只记账不唤醒」的异步挂起：BotArk 是按轮等平台回复，没有后台唤醒，不需要。
- 结构化任务契约（标题、目标、验收点）：另开方案，见同一篇文章分析的第 2 条。

## 测试
- 单元：`courtesyOnly` 命中「收到」「好的，谢谢 @A」「👍」「OK!」「我先查一下，稍后回复」；不命中「好的，结论是 A 方案」「收到，以下是三点意见：……」「谢谢，补充一点：……」。
- 单元：普通成员、总控座位的提示词里都有 `COURTESY_RULE`；`plainAssistant` 没有。
- 假平台剧本 `courtesy-skip`（新）：relay 三人，第二位回「收到，谢谢」→ 不入群（做法 A）、不派人，第三位照常接到上一条有内容的稿；`sentIncludes` 断言第三位收到的原文里没有「收到，谢谢」。
- 现有 15 个剧本保持全过。

## 验收
- 真机（用户自己测，不用真实账号替用户发消息）：3 人接力群，看是否还出现只有「收到 / 好的」的气泡。

## 实现（2026-12-07，用户「开工」后）

- `rooms/courtesyReply.ts`：`isCourtesyReply`（去掉 @名字、标点、表情后 ≤12 字、全由词库组成、不含「不/没/别/未」；`[FINAL]` / `[HANDOFF]` 开头、多行的不算）和 `courtesyApplies`。
- 只在这几种情况下折：回给**另一位成员**的消息（用户发的不折，「好的」可能就是答案）；有总控的群里普通成员的回复照常交回总控，不折；对方叫你「在吗 / 回一声」的不折。
- 默认流程与迟到回复都处理；工作流（并行 / 评审 / 接力）里由用户的消息触发，不折。接力里客套回复本来就不 @ 人，这一枝自然结束（原方案「直接轮到下一位」改为此）。
- `RoomMessage.courtesy`；`turnPrompt` / `seatPrompt` 的上下文跳过它；界面 `RoomCourtesyLine`（12px 灰字，悬停说明）。
- `COURTESY_RULE` 加在普通成员（`SHORT_REPLY_RULE + CREDIT_RULE` 之后）和总控座位，不加在 `plainAssistant`。
- 测试：`courtesyReply.test.ts`、rooms.test.ts 两条、goxfFixtureCheck 新字段 `courtesy`；剧本 `scripts/fixture/courtesy-skip.json`（两轮：乙客套→灰字、甲下一轮的原文不含它）。
