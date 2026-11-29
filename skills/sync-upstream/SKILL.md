---
name: sync-upstream
description: 同步上游 qybaihe/botark 新版本到 goxf/portable 时用
---
1. `git fetch upstream`，把 main 快进到上游（main 只做镜像，不改）。
2. 开分支 `goxf/feat-merge-upstream-<版本>`，把 main 用 merge 提交合进来（保留上游历史，不 squash）。
3. 冲突原则：功能以我们为准；上游给了英文的文字换成 `desktopCopy(中, 英)`，我们独有的文字保持中文；默认语言保持中文。
4. 合并后按 skills/capsule-overrides 检查被改回的胶囊样式；按 docs/goxf-design.md 跑 design:check。
5. 门槛：`npm run typecheck`、`npx vitest run`、`npx electron-vite build`；PR 正文写冲突数和处理方式。
6. 不推上游、不给上游开 PR。
