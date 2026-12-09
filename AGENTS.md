# BotArk 自用版 · 项目规则

遵守通用规则（服务器 /root/ops/GLOBAL-RULES.md）。私密信息和机器身份见服务器 /root/ops/projects/botark.md。本文件与通用规则冲突时先问用户。

## 目标与范围
多 AI Bot 聚合桌面端（Electron + TypeScript）的自用分叉：在上游基础上加自用功能，出 Windows zip 便携版并自更新。

## 仓库与分支
- 分支：main 只读镜像（sync-upstream.yml 每 6 小时自动镜像上游 qybaihe/botark），定制在 goxf/portable，见 CUSTOMIZATIONS.md；能回馈上游的优先提上游 PR（要用户同意）。同步上游走自动开的「同步上游」PR（见 skills/sync-upstream）。
- 不直接推上游；要给上游的改动，等用户同意后整理明细，由用户挑，再开上游 PR。
- PR 一律 base goxf/portable，分支名 goxf/feat-*、goxf/fix-*；定制 PR 正文写 CUSTOMIZATIONS.md 编号（GX-xxx），新定制先加一行。

## 门槛
`npm run typecheck`、`npx vitest run`（src/main/mcp/hub.test.ts 满载并发下已知超时）、`npx electron-vite build`；界面改动加 design:check。

## 机器与身份
- 云电脑：写代码、跑门槛、开 PR。
- 一台本地 Windows 机器，身份 = 开发：只做真机事项（运行、zip 便携版自更新 BotArkData\update.log、perf.log、真实账号登录）。路径、通道见服务器。测试包解压到单独目录，用它自己的 BotArkData；命令用绝对路径。

## 发版
见 skills/release：合并即出测试版并报版本号；正式版先升 goxfBuild、打 tag，要用户同意。

## 界面
设计规范 docs/goxf-design.md。界面改动先出效果图（skills/ui-mock），用户说「开工」才写代码。

## 红线
- 不碰用户自己在用的 BotArk 和它的 BotArkData（旧版叫 BotArk-Data）；不动用户已开的窗口，不碰桌面 1。
- 不用用户的真实账号替他发消息、开项目，测试前先问。
- 服务器只读取，改动要用户同意。
- 例外（用户 2026-11-28 定）：服务器地址和 root 账号名可以出现在本公开仓库；令牌、密码、真实数据仍不进仓库。

## 口令
- 「盘点」：四段汇总 等你回答 / 等你动手 / 我在做 / 搁置，带编号和总数。
- 「合并」：由 AI 用 gh 合并；多个待合并一次列给用户批。

## 本项目技能
| 技能 | 何时用 |
|---|---|
| skills/ui-mock | 任何界面改动开工前出效果图 |
| skills/sync-upstream | 同步上游新版本 |
| skills/capsule-overrides | 合并上游后恢复全圆胶囊样式 |
| skills/release | 报测试版版本号、发正式版 |

## 专题资料
- docs/goxf-design.md：界面设计规范
- docs/hark/、docs/museai/、docs/grokbot-protocol/：各 Bot 平台接口笔记
- docs/fixture.md：假平台验收（不登录真账号验群聊轮转、交接、[FINAL]、再发一次）
- docs/references/：参考项目笔记（pibot.md：Pi Bot v0.0.3，群聊编排、手机端、更新体验）
- handoff/next.md：下一版待办（Issue #2–#7）

## 交接
| 文件 | 写什么 | 什么时候写 |
|---|---|---|
| handoff/state.md | 当前状态（覆盖写，一屏内） | 每次合并后 |
| handoff/decisions.md | 定下的事和理由（只增） | 有新决定时 |
| handoff/log.md | 历史流水（只增） | 每次合并后 |
| 草稿 PR 正文「进度与交接」 | 做到一半的事 | 每完成一块 |
- 开工：读 handoff/state.md 和 PR 列表，以 GitHub 实际状态为准。
- 进行中：草稿 PR 正文写「负责：<工具>/<账号> · 预计 <北京时间>」和「进度与交接」；已有负责人的 PR 不碰。
- 合并后：覆盖 state.md、追加 log.md、有新决定写 decisions.md，一个提交带 [skip ci]。
