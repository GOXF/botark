# 上游同步失败：诊断与建议（2026-12-12 北京）

## 现象
- 工作流「Sync upstream」（sync-upstream.yml，定制分支 goxf/portable）连续失败 5 次：2026-12-09 19:39、12-10 11:18、12-11 07:02、12-11 23:21、12-12 17:43（北京）。上次成功：2026-12-09 07:37 北京。
- 失败在第 5 步「合进定制分支（开 PR 或报冲突）」。第 4 步镜像正常，main 与上游 main 一致。
- 2026-12-12 傍晚（北京）核对：goxf/portable 比上游 main 落后 19 个提交（上游 v0.20.0 那批）、领先 501 个（定制提交）。

## 原因
1. 把上游合进 goxf/portable 冲突，24 个文件：
   - android/BotArk/app/build.gradle.kts
   - android/BotArk/app/src/main/java/com/qybaihe/botark/model/SyncProtocol.kt
   - android/BotArk/app/src/main/java/com/qybaihe/botark/service/DesktopBridgeClient.kt
   - android/BotArk/app/src/main/java/com/qybaihe/botark/viewmodel/BotArkViewModel.kt
   - package-lock.json
   - package.json
   - src/main/hark/harkClient.ts
   - src/main/hark/harkStream.test.ts
   - src/main/index.ts
   - src/main/mcp/workspacePortal.ts
   - src/main/mobileSync/mobileSyncIpc.ts
   - src/main/mobileSync/mobileSyncServer.ts
   - src/main/muse/accountProxy.test.ts
   - src/main/muse/accountProxy.ts
   - src/preload/index.ts
   - src/renderer/src/components/chat/MessageBubble.tsx
   - src/renderer/src/components/chat/MessageList.tsx
   - src/renderer/src/components/settings/GeneralSettingsSection.tsx
   - src/renderer/src/components/sidebar/BotListItem.tsx
   - src/renderer/src/services/mobileSyncBridge.ts
   - src/renderer/src/store/botStore.ts
   - src/renderer/src/store/delivery.test.ts
   - src/shared/bridge.ts
   - src/shared/mobileSync.ts
2. 冲突时本应自动开「上游同步冲突」Issue，但创建失败：`GraphQL: Resource not accessible by integration (createIssue)`。工作流顶层已写 `issues: write`、仓库 Issues 已开启，原因待查；该命令带 `|| true`，所以只是没开出 Issue，不是失败主因。
3. 仓库没有 `SYNC_PAT` 密钥，工作流一直回退到 GITHUB_TOKEN。眼下不影响第 4 步，但上游一旦改 `.github/workflows/` 下的文件，镜像推送会被拒（同类问题已在 GOXF/DeskBox 发生）。

## 证据（最近一次失败的日志摘句）
```
CONFLICT (content): Merge conflict in android/BotArk/app/build.gradle.kts
CONFLICT (content): Merge conflict in package.json
CONFLICT (content): Merge conflict in src/main/index.ts
…（共 24 个文件，清单见上）
GraphQL: Resource not accessible by integration (createIssue)
::error::合并上游有冲突，见 Issue「…」
```

## 推荐方案
- 接手已有草稿 PR #117（同步上游 v0.20.0，待认领）：它已无冲突拣入 8 个提交，剩下的就是上面这批冲突。按 skills/sync-upstream 和 CUSTOMIZATIONS.md 在 #117 上解冲突，过门槛后合并；合并后 goxf/portable 跟上上游，定时同步应恢复。
- 顺带：加 `SYNC_PAT` 密钥（细粒度令牌，只授权本仓库：Contents 写、Workflows 写、Pull requests 写、Issues 写），新令牌同时录进维护者自己的密码库；有了它 createIssue 大概率也能成功（待验证）。

## 备选方案
- 不用 #117，等下一次定时运行失败后，从 goxf/portable 开新分支 `git merge` 上游 main 一次解完 24 个文件。缺点：#117 已做的 8 个拣入会重复劳动。

## 预计用时
- 解 24 个文件冲突并过门槛（typecheck、vitest、electron-vite build）：约 3–5 小时。
- 加 SYNC_PAT：约 15 分钟。

## 验收条件
- #117（或替代 PR）合进 goxf/portable 后，goxf/portable 落后上游 main 0。
- 门槛全过：`npm run typecheck`、`npx vitest run`、`npx electron-vite build`。
- 下一次定时「Sync upstream」成功；若再有冲突，能自动开出 Issue。

## 进度与交接
- 已完成：诊断（本文件）。没有改代码、没有加密钥、没有触发工作流、没有动 #117 的分支。
- 下一步：认领 #117 → 解冲突 → 合并 → 加 SYNC_PAT → 查 createIssue 权限 → 合并后更新 handoff/state.md、log.md，本诊断文件可在那时删除或并入。
- 未确认点：createIssue 为何无权限；是否要 SYNC_PAT 由维护者定。
