---
name: sync-upstream
description: 同步上游 qybaihe/botark 新版本到 goxf/portable 时用
---
平时不用手动：.github/workflows/sync-upstream.yml 每 6 小时把上游 main 镜像到本仓库 main，并在 sync/upstream 分支把上游合进 goxf/portable。干净就开 PR「同步上游 <短 sha>」，冲突就开 Issue「上游同步冲突 <短 sha>」。

处理同步 PR：
1. 对一遍 CUSTOMIZATIONS.md，看上游改动碰到哪些 GX 项的文件。
2. 这个 PR 用 merge 提交合（保留上游历史，**不 squash、不 rebase**），否则下次同步又从老基点算。
3. GITHUB_TOKEN 开的 PR 不自动跑 CI：在 PR 页手动 re-run，或推一个空提交。
4. 门槛照常：`npm run typecheck`、`npx vitest run`、`npx electron-vite build`、剧本；合并要用户说「合」。

处理冲突 Issue（或要手动同步时）：
1. 从 goxf/portable 开分支 `goxf/sync-upstream-<版本>`，`git merge upstream/main`（merge 提交，不 squash）。
2. 冲突原则：功能以我们为准；上游给了英文的文字换成 `desktopCopy(中, 英)`，我们独有的文字保持中文；默认语言保持中文。对照 CUSTOMIZATIONS.md。
3. 合并后按 skills/capsule-overrides 检查被改回的胶囊样式；按 docs/goxf-design.md 跑 design:check。
4. 门槛同上；PR 正文写冲突数和处理方式，合并用 merge 提交。
5. 上游已原生支持的定制：台账里改「退役：原因，日期」。
