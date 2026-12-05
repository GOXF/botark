> 基线：goxf/portable `737c6ea`（2026-12-04）。来源：Hark 协作群聊体检（2026-12-04 说明书第 12 节）。
> 这是方案稿，代码还没写。接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动先出效果图（skills/ui-mock），用户说「开工」再写代码。Muse 相关真机测试由用户自己做。

# 中间态词库：不把半截回复当定稿

## 问题
网页类成员（Muse、Grok、Hark 等）在生成过程中会短暂显示「正在思考」「仍在发送中」「正在检索」「努力思考中」「正在预热」这类占位文字。若在这一刻判定回复结束：
- 群里记下的是一句占位话，后续接力 / 评审拿到的是空内容；
- 配合 #61 的重试逻辑，可能把「其实还在生成」当失败再发一次，对方收到两遍。

现在 `rooms/model.ts` 只有 `isFinal`（`[FINAL]` 前缀）；`roomStore.ts:995` 只为 grok 处理了 FINAL 尾巴。没有统一的「这是不是中间态」判断。

## 改法
1. 新增 `rooms/transientReply.ts`：
   - `TRANSIENT_PATTERNS`：中英文占位词（正在思考 / 思考中 / 努力思考中 / 正在检索 / 正在搜索 / 正在预热 / 仍在发送中 / 正在生成 / 正在输入 / Thinking… / Searching… / Generating… / Working on it / 单独的省略号）。只匹配**整条回复基本就是占位词**的情况（去掉空白和标点后长度很短），避免误伤正文里提到「正在思考」的正常回复。
   - `isTransientReply(text): boolean`。
2. 收回复处（roomStore 里拿到成员最终文本、写入消息之前）：若 `isTransientReply`，继续等待到平台给出 done 或超时；超时后标记「回复未完成」而不是当正常回复，也不触发重发。
3. 送达状态与 #61 对齐：中间态超时 → 「不确定」状态，不自动重发。
4. 各平台 main 进程适配器里如果已有自己的 streaming/busy 判断，以平台判断为准，词库只做兜底。

## 测试
- `transientReply.test.ts`：占位词命中；「我正在思考你的问题，答案是 42」不命中；空字符串、纯省略号命中。
- 流程测试：成员先回「正在思考…」再回正文，群里只出现正文一条。

## 验收
- 真机（Muse 由用户测）：问一个需要联网检索的问题，群里不出现「正在检索」这类单独一条消息；接力下一跳拿到的是正文。

## 依赖
- 与 #61（送达「不确定」状态）有关，建议在 #61 之后合并，或在本 PR 里只加词库和判断，接线留给 #61 合并后。

## 补充：Pi Bot 参考（2026-12-05）
来源 w01fb0ss/pibot（Apache-2.0），只借思路。
1. **组装上下文时跳过还在生成的消息**：pibot `group-context.ts` 取线程历史时直接丢掉 `status === "streaming"` 的消息。BotArk：`turnPrompt` / `seatPrompt` 里 `recent` 过滤掉仍在流式输出、或 `isTransientReply` 为真的消息，别的成员不会读到半截话。
2. **执行回执**：pibot `group-execution-receipt.ts` 防止「规划轮」或某个成员的交付被当成最终结论。BotArk 对应：成员回复只有在平台给出 done 且不是中间态时才允许带 `[FINAL]` 结束本轮；中间态带 `[FINAL]` 时忽略该标记并继续等。

### 补充测试
- 群里有一条 streaming 中的成员消息时，另一位成员的提示词里没有它。
- 「[FINAL] 正在思考…」不结束本轮。
