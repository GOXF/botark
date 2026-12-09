> 基线：goxf/portable `ce363a3`（2026-12-06）。来源：参考项目 BytePioneer-AI/codex-host（LGPL-3.0，v0.36.0，2026-12-06 分析，服务器 ref show codex-host），只借思路、不搬代码。
> 接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动加 `npm run design:check`，并先出效果图（skills/ui-mock），用户说「开工」才写。
> 负责人：待认领（用户 2026-12-06 指定交给其他 AI）。
> 进度（2026-12-09）：效果图 v47 已出；用户定「文件」做右栏第 5 页、交接时「一起带过去」逐个开关。实现见分支 goxf/feat-rooms-member-files（CUSTOMIZATIONS GX-006）。与本方案的出入：清单从消息现算、不另存 room.files，也不做本机缓存目录；room_memory.file 取全文这次没做（摘要只带前 300 字）。

# 群文件：成员产出的文件传给下一位，群间交接带文件

## 问题
- 成员回复里的文件、图片（`RoomMessage.media: MuseMediaPart[]`）和工具结果（`tools`）**不进其他成员的提示词**：`model.ts` `formatPost` / `messageWithReferences` 只拼文字、用户附件和引用。例：Hark 做了 HTML，轮到 Grok 审时拿不到。
- 群间交接（`handoff.ts` `handOffFinal`）只带 [FINAL] 文字，附件和中间产物丢失。
- 网页 Bot 各在自己云端沙箱，天然隔离，所以要解决的是「传」，不是「隔离」。

## 改法
1. **群文件清单**（数据）：`room.files: Array<{ id, name, mimeType, size, fromBotId|'user', messageId, createdAt, source: 'attachment'|'media', path? }>`；用户附件和成员 media 都登记，同名按版本号区分。大文件内容不进 rooms.json，只存元数据和本地缓存路径（userData/rooms/files/<roomId>/）。
2. **传给下一位**：触发这位成员的消息带的文件——平台能收（`platformAccepts`）就作附件发；收不了就写「文件名 + 类型 + 大小 + 前 300 字（文本类）」，并加只读工具 `room_memory.file {"id"}` 按需取文本（复用 #71 的 room_memory 工具通道，单次上限 1500 字）。
3. **其他成员的提示词**：`formatPost` 对带 media 的消息追加「[文件：a.html（来自 @Hark）]」标签，至少让对方知道有这个文件。
4. **群间交接**：`handOffFinal` 把 [FINAL] 消息及其引用到的文件一起带过去。
5. **界面（先出效果图）**：右侧栏加「群文件」页，按成员分组，点开复用文件卡片（`goxfOpenFile`：html/pdf/zip 交系统打开，exe 不直接打开，只放行 http(s)）。

## 不做
worktree 隔离；本地工作区门户成员的并发写冲突（另议）。

## 验收
- 单测：media 登记、附件/文字两种送法按平台分流、交接带文件。
- 真机：Hark 产出 HTML → 下一位 Grok 收到附件并能点评内容。
