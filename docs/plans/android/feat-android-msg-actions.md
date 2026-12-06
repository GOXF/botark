> 基线：goxf/portable `f22dc26`（2026-12-06）。用户 2026-12-06 17:08 北京确认第一批范围。

# 手机端补功能 · 第一批（消息操作与输入）

## 范围（6 项）
1. 复制整条消息：长按气泡弹菜单 → 复制。只改安卓。
2. 引用回复：菜单 → 引用，输入框上方出引用条，可取消。协议 `MobileSendCommand` 加 `replyToId`、`replyQuote`（可选）；电脑端照 Composer 的做法以 `> 引文` 拼进正文发给 Bot，并在电脑气泡上显示引用。
3. 再发一次：菜单 → 再发一次，把原文重新发出（复用 `retry` 路由，任何状态都可用）。
4. 撤回：菜单 → 撤回。电脑端新增 `recall` 命令，走 goxfRecall 同一路径（停止本轮、隐藏气泡、下一条带 IGNORE_NOTE），手机把原文放回输入框。
5. Markdown：标题、列表、代码块（可复制）、表格（横向滚动）、引用块；链接仍只放行 http(s)。
6. 发任意文件：附件按钮改为系统文件选择器（不限图片视频），大小上限沿用电脑端。

## 不做
- 编辑已发消息、表情回应（电脑端没有）。

## 步骤
1. 效果图（skills/ui-mock）→ 用户说「开工」。
2. 安卓代码 + 电脑端协议/路由 + 测试。
3. 门槛：typecheck、vitest、electron-vite build、Android CI。

## 实现要点（2026-12-06 开工后）
- 再发一次：电脑端单聊只有「失败/未回复」的原地重试；手机这边任何状态都可用——失败/未回复照旧原地重试，其余再发一条新消息；在 Bot 回复上 = 重发它回答的那条用户消息（与群聊「重新生成」同理，跳过已撤回的）。附件已不在电脑本机时拒绝（409），不悄悄只发文字。
- 引用：手机发 replyToId/replyQuote；电脑端 queueMobileMessage 存进消息，deliver 照 Composer 拼 `> 引文`（Grok 仍走平台自带引用），电脑气泡显示引用；不动电脑端输入框自己的引用目标。
- 撤回：新路由 POST bots/:id/messages/:mid/recall → goxfRecall.recallMessage（停止本轮、隐藏、电脑输入框也回填、下一条带 IGNORE_NOTE）；手机发的下一条也带 IGNORE_NOTE；快照给手机 `recalled: true`，并去掉 IGNORE_NOTE 前缀。
- Markdown：手写小解析器（ui/markdown/），没加依赖；链接只放行 http(s)。
- 发文件：/send 体积上限 16MB → 72MB，让 50MB 文件（base64 后约 67MB）能过；图片 20MB、其他 50MB，同电脑端 attachmentDraft.ts。
- 代码：电脑端逻辑放 src/renderer/src/services/mobileSyncActions.ts；安卓 ChatScreen 775→395 行（拆出 ChatComposer/ChatAttachments/ChatMediaPreview/ChatApprovalCard/ChatMessageMenu）。

## 进度与交接
- 负责：Hark/GOXF · 效果图预计 2026-12-06 18:00 北京
