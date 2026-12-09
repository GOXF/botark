# 定制台账（CUSTOMIZATIONS）

本仓库 fork 自 qybaihe/botark（上游分支 main）。main 是上游只读镜像，定制都在 **goxf/portable**（本仓库的定制分支，不叫 goxf，原因见 docs/fork-sync-plan.md）。规则见 GOXF/ai-workflow docs/fork-sync.md。
每个定制 PR 正文写对应编号；新定制先在下表加一行。退役的不删，状态改「退役」并写原因和日期。

2026-12-08 首次建账：`git log --first-parent upstream/main..goxf/portable` 共 441 条（含 15 次合上游），`git diff --stat upstream/main...goxf/portable` 876 个文件，+83531 / −5160。按功能归类如下，括号里是代表性 PR。

| 编号 | 改了什么 | 涉及文件或目录 | 原因 | 能否回馈上游 | 状态 |
|---|---|---|---|---|---|
| GX-001 | 身份隔离·数据目录：便携版数据放 exe 旁 BotArkData（旧名 BotArk-Data 自动改名） | src/main/goxfPortable.ts | 和原版装在同一台机器上不互相覆盖数据 | 部分已回馈（#38 改用上游实现） | 现役 |
| GX-002 | 身份隔离·更新源：自更新读 GOXF/botark 的 release（正式 / 测试两个通道），不读上游 | src/main/goxfUpdater.ts | 自用版只装自己的构建 | 否 | 现役 |
| GX-003 | 身份隔离·应用名与应用 ID：**未隔离**，appId 仍是 com.qybaihe.botark、productName 仍是 BotArk；版本号多一个 goxfBuild | electron-builder.config.cjs、package.json | 目前只发便携版，靠 GX-001 隔离；装安装版会和原版撞 | 否 | 待定（要不要改名由用户定） |
| GX-004 | Windows zip 便携版 + 原地自更新：文件级增量（manifest + resources 补丁）、整包兜底、暂停/取消、update.log、更新提示 | src/main/goxfUpdater.ts、goxfFastBuild、scripts/goxf-fast.mts | 自用只用便携版 | 否 | 现役 |
| GX-005 | 发布流水线：goxf/** 分支推送出测试版 + APK，tag 出正式版，快速增量构建 | .github/workflows/goxf-portable.yml、scripts/ | 每个 PR 分支都能真机试 | 否 | 现役 |
| GX-006 | 协作群（rooms）：调度、管理员、自主接力、交接 [HANDOFF]、任务契约、可交给白名单、协作链、每小时上限、暂停续跑、评审修复、失败分类、不确定送达、短回复与不客套、群文件（成员产出的文件传给下一位、群间交接带文件）（#9 #44 #48 #49 #61 #66–#71 #74–#76 #83 #97 #98 #101–#104） | src/renderer/src/rooms/ | 多 Bot 协作是自用核心 | 个别可（#80 已回馈上游） | 现役 |
| GX-007 | Hark 平台增强：登录与会话续期、项目新建/删除/自动起名、实时状态行、额度与邀请、请求卡片（绑卡直接填）、翻历史、后台项目「工作中」（#12 #105 #106 #107） | src/main/hark/、src/renderer/src/services/harkWork.ts 等、src/renderer/src/components/hark/ | 用户主要用 Hark | 个别可（#79 已回馈上游） | 现役 |
| GX-008 | Muse 平台：额度、新会话、图片选项、渲染类型、API 目录（#11 #30 #32–#34） | src/main/muse/、src/main/muse-native/ | 自用平台 | 否 | 现役 |
| GX-009 | 代理池：mihomo 订阅、按账号分配代理（#41 #43） | src/main/goxfMihomo.ts、goxfProxySubs.ts | 多账号分线路 | 否 | 现役 |
| GX-010 | 工作台 / 看板 / 分屏 / 弹出窗（v12 workspace，#1） | src/renderer/src/components/canvas/、workspace/、src/renderer/src/workspace/ | 多会话同时盯 | 否 | 现役 |
| GX-011 | 聊天体验：右键菜单、引用回复、撤回、图片预览左右切换、文件卡与下载进度、长回复折叠（#27 #40 #64） | src/renderer/src/components/chat/ | 自用习惯 | 部分可（#78 已回馈上游） | 现役 |
| GX-012 | 换皮与设计规范：BoardUI token 层、基础组件、design:check 对比度检查、胶囊覆盖（#46 #62） | docs/goxf-design.md、skills/capsule-overrides、src/renderer/src/components/ui/ | 统一界面 | 否 | 现役 |
| GX-013 | 界面效果图流程：mock 注册表与 work/mock/*.png（随仓库跟踪） | src/renderer/src/mock/、work/mock/、skills/ui-mock | 界面改动先出图再写代码 | 否 | 现役 |
| GX-014 | 剧本回归（fixture）：npm run fixture -- all | scripts/、tests/ | 合并门槛 | 否 | 现役 |
| GX-015 | 性能：长聊天、空闲快照、媒体缓存上限、perf.log（#39 #45） | src/renderer/src/、src/main/goxfPerf.ts | 长时间挂机 | 部分可 | 现役 |
| GX-016 | 安卓手机端（#79 方案进行中） | android/ | 手机看和回 | 否 | 现役 |
| GX-017 | MCP 控制入口：外部 AI 操作 BotArk（#96） | src/main/mcp/ | 让别的 AI 调 BotArk | 否 | 现役 |
| GX-018 | 托盘与窗口：Windows/Linux 关闭到托盘、F12 开关 DevTools、侧栏双击改名 | src/main/、src/renderer/src/components/sidebar/ | 自用习惯 | 可 | 现役 |
| GX-019 | 中文默认：我们独有的文字保持中文，上游英文换成 desktopCopy(中, 英) | src/renderer/src/lib/i18n*、desktopNotices.ts | 用户要中文 | 否 | 现役 |
| GX-020 | 已回馈上游的三项：预览允许 blob: 帧（上游 #78）、Hark 连接按钮（上游 #79）、群里已送达未回复（上游 #80） | 见上游 PR | 上游也用得上 | 已回馈 | 退役：上游已合，2026-11-27 |
| GX-021 | 网页补充取数（CDP）：接口没给文件时，在该账号分区的离屏网页里只读地找出文件链接，下载后登记进消息 media（单聊文件卡、群文件 #83 都能看到）；默认关；第一步样板 Hark（#85） | src/main/cdp/、src/shared/cdpFallback.ts、src/renderer/src/services/cdpFallback.ts、docs/plans/feat-cdp-web-fallback.md | 有的平台接口只给文字，网页上却有文件 | 否 | 现役（默认关，未真机） |
| GX-022 | 资料来源：设置「默认项目目录」（新群自动绑定，单聊拉群 / 群间交接沿用来源）；单聊工作区 `chat:<botId>`（绑了才加 [TOOL]）；`grep` 按内容搜；SSH 服务器作工作区（ssh2 SFTP，只读默认、根目录 realpath 限制、主机指纹首连确认 / 变了拒连、凭据 safeStorage 加密、不执行远端命令，Hark 门户同样走 SSH）；群「工作区」页与单聊信息栏「资料」浏览（#78） | src/main/mcp/sshWorkspace.ts、sshConnector.ts、workspaceSources.ts、workspaceGrep.ts、hub.ts、workspacePortal.ts、src/renderer/src/components/sources/、src/renderer/src/services/workspaceSources.ts、chatWorkspace.ts、docs/plans/rooms/feat-workspace-sources.md | 群和单聊看不到项目资料、服务器资料 | 否 | 现役（未真机） |

合上游前对一遍这张表，重点看 GX-004/005（更新与发布）、GX-006（rooms）、GX-007（Hark）涉及的文件，最容易和上游撞车。
