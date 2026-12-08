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
