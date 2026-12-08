# 二开同步上游：本仓库迁移计划

2026-12-08 北京，由 ai-workflow 工作流开出（用户 2026-12-08 14:02 北京：「把每个项目应该怎么做给他们开出去 PR，对应项目直接去进行」）。
做法依据：GOXF/ai-workflow 的 docs/fork-sync.md（模板在 templates/fork-sync/）。本 PR 只放计划，**由本项目的 AI 接手执行**；做完删掉本文件或改成「已完成」。
动线上分支（改默认分支、重置 main、force 推）前先推备份分支 `backup/<分支>-20261208`，并先问用户。

## 现状
- 上游 qybaihe/botark@main。你在上游有协作权限，已有 3 个 PR 合进上游（#78–#80）。
- main 只是手动镜像（落后上游 11，无自有提交）。
- 定制在 goxf/portable（领先上游约 481 提交），本仓库开着的 10 个 PR 都以它为目标；另有若干 goxf/* 旧分支。
- 无自动同步、无台账。

## 要做
1. goxf/portable 改名为 goxf（GitHub 分支改名会自动把开着的 PR base 跟过去），设为默认分支。
2. 逐个看其余 goxf/* 分支：已并进 goxf 的删；还要的开 PR 到 goxf；回馈上游的走上游 PR。列清单给用户确认后再删。
3. main 快进到上游最新（无自有提交，可直接 `git push origin upstream/main:main`）。
4. 拷 templates/fork-sync/sync-upstream.yml 到 goxf 的 .github/workflows/，UPSTREAM_REPO=qybaihe/botark、UPSTREAM_BRANCH=main；仓库设置开 Actions 写权限和「允许创建 PR」；手动跑一次。
5. 补 CUSTOMIZATIONS.md：`git log --oneline upstream/main..goxf` 按功能归类编号 GX-001…；已被上游合并的标「退役：上游已合，日期」。身份隔离（应用名、数据目录、更新源）各占一项。
6. AGENTS.md 加一行「分支：main 只读镜像，定制在 goxf，见 CUSTOMIZATIONS.md；能回馈上游的优先提上游 PR」。

## 已完成（2026-12-08 17:05–17:20 北京，用户「做」「合」）
- main 备份到 `backup/main-20261208`（ecbe7c5），快进到上游 92cdb55（v0.19.0）。
- Actions：Read and write，允许 Actions 建 PR。默认分支改为 goxf/portable。
- #108 合入（f4a111c）。首跑 Sync upstream：镜像成功，合上游 26 处冲突——#37、#99 当时 squash 合，上游提交不在历史里。
- #110 用 `merge -s ours` 只记上游祖先（文件零改动），merge 提交合入（68d7210）。再跑同步：全绿、无新提交。
- 删 64 个已合分支。`goxf/room-short-replies` 恢复保留（含未移植的 Muse 服务挂掉分两行，40d0cc3）；`goxf/feat-rooms-ui-mocks` 保留（v39 效果图源文件）。
- 遗留：冲突时自动开 Issue 被拒（Resource not accessible by integration），下次冲突再查，可能要配 SYNC_PAT。
- 教训：新建或恢复任何 `goxf/**` 分支都会出测试版，测试通道会装上它（17:11 恢复 40d0cc3 → 用户 BotArk 降到 0.18.0）。旧提交要留就用 `backup/`、`archive/` 名字。

## 进度（2026-12-08 北京，BotArk 项目维护接手）
已在本分支做完（不动线上分支）：
- 第 4 步文件：`.github/workflows/sync-upstream.yml`（UPSTREAM_REPO=qybaihe/botark，CUSTOM_BRANCH=goxf/portable）。合进 goxf/portable 且它成为默认分支后定时任务才生效。
- 第 5 步：`CUSTOMIZATIONS.md`，GX-001…GX-020。GX-003（应用名 / 应用 ID 仍同上游）标「待定」。
- 第 6 步：AGENTS.md 分支一行；`skills/sync-upstream` 改成处理自动同步 PR / 冲突 Issue。

### 和计划不同：定制分支不改名为 goxf
Git 里 `goxf` 和 `goxf/xxx` 不能同时存在（refs/heads/goxf 是文件还是目录二选一）。本仓库 9 个开着的 PR 分支、测试版发布（goxf-portable.yml 触发 `goxf/**`）、分支命名规则 goxf/feat-* goxf/fix-* 都靠这个前缀。改名就得把这些全改掉。
建议：定制分支保持 **goxf/portable**，设为默认分支；工作流 env 已按此写。

### 要用户点头才做（动线上仓库）
1. 默认分支 main → goxf/portable。
2. main 快进到上游（现落后 11、领先 0，无独有提交）。先推 `backup/main-20261208`。
3. 仓库设置 → Actions：Workflow permissions 改 Read and write（现为 read），勾 Allow GitHub Actions to create and approve pull requests；合进来后手动跑一次 Sync upstream。
4. 删分支（清单如下，先推不了备份的不删）。

### 分支清单（共 75 个，main、goxf/portable 除外 73 个）
- 保留（9 个开着的 PR + 本分支）：goxf/feat-android-companion #79、goxf/feat-cdp-web-fallback #85、goxf/feat-rooms-dispatch-naming #68、goxf/feat-rooms-external-member-edit #73、goxf/feat-rooms-member-files #83、goxf/feat-rooms-member-rebind #84、goxf/feat-rooms-usage-budget #77、goxf/feat-workspace-sources #78、goxf/refactor-room-store-split #72、aiw/fork-sync-plan #108。
- 可删·PR 已合（47 个）：#1 #9–#14 #29 #30 #32–#34 #37–#49 #50 #52 #53 #61 #66 #67 #69–#71 #74–#76 #86 #97 #98 #101–#107 的分支。
- 可删·PR 已关（1 个）：goxf/room-short-replies（#51，由 #97 取代）。
- 可删·无 PR 但已全部在 goxf/portable 里（9 个）：fix/hark-project-autotitle、fix/room-hark-tail-reply、goxf/feat-handoff、goxf/feat-pane-tabs、goxf/feat-pipeline、goxf/feat-popout、goxf/merge-pr50、goxf/merge-upstream-0.16、goxf/merge-v14。
- 可删·已合进上游（3 个）：goxf/up-media-blob-preview（上游 #78）、goxf/up-hark-connect-button（上游 #79）、goxf/up-rooms-no-reply（上游 #80）。
- 要用户看（各领先 goxf/portable 1 个提交）：fix/hark-login-sync（2026-11-22 dot 粘贴导入后推进对话框）、goxf/feat-rooms-ui-mocks（2026-12-05 v39 效果图）、goxf/perf-long-chat（2026-11-28 WIP，后来 #39 perf-long-chat-2 已合）。
