# 假平台验收（goxf-fixture）

在云电脑上不登录任何真账号，验证群聊的轮转、交接、[FINAL] 收尾、没回复后「再发一次」。

    npm run fixture -- all            # 先 build，再跑 scripts/fixture/*.json
    npm run fixture -- relay --no-build --out work/fixture

- Linux 无显示器：先起 `Xvfb :99 &`，再 `DISPLAY=:99 npm run fixture -- all`。缺 libgtk-3 时 `sudo apt-get install -y libgtk-3-0 libnss3 libgbm1 libasound2`。
- 每次用临时 `--user-data-dir`，跑完删掉；不读写任何 BotArk 数据目录。
- 假平台只在 `?e2e=1`（或 localStorage `BOTHUB_E2E=1`）且有 `BOTARK_FAKE_SCRIPT` 时注册，正常使用不会出现（`src/adapters/fake/FakeAdapter.ts`）。
- 剧本：`bots`（名字、账号）、`script.accounts[].steps`（`text` 回复；`kind: silent | abort | error | lost`；`delayMs`；`error` = 没发出去，`lost` = 发出后确认前超时，记「可能已送达，未确认」，PR #61）、`rounds`（`say` 发消息或 `retry` 再发一次，`expect` 见 `scripts/fixture/check.mjs`）。
- 每步输出 `<剧本>-<步>.png` 和 `.json`（消息、错误条、平台收到的原文）。退出码 0 = 全过。
- 剧本 uncertain-delivery：确认前超时显示「可能已送达，未确认」而不是「未送达」（PR #61）。
- 剧本 route-by-description 需要「谁来答」（PR #48）。
- 「谁来答」第 1 步剧本：coordinator-no-pick（选不出→总控，总控派给成员）、coordinator-quota-backup（总控额度不足→备用）、coordinator-error-best（总控、备用都报错→打分最高的在线成员）、mention-direct（@成员直达、@总控、成员答不上→总控）。
- 剧本可选字段：`prefs`（并入 bothub-prefs-v1，如 `roomCoordinatorId`、`roomBackupCoordinatorId`）、`roomBots`（进群的 bot id，默认全部；总控可以不在群里，需要时自动加入）；`expect` 新增 `routeReasons`、`sentIncludes`、`members`（见 scripts/fixture/check.mjs）。
- 2026-12-06 加：剧本 `config`（调 updateRoomConfig，如 `{"workflow":"relay"}`）；回合 `stopAfterMs`（发出后多久按停止）、`settleMs`（检查前多等，给迟到回复）；假平台步骤 `kind: late`（先报没回复，`lateMs` 后再发正文）；`expect` 新增 `sentExcludes`、`sentLastIncludes`、`sentLastExcludes`。剧本 relay-long（接力长稿头+尾）、quiet-everyone（并行 @所有人 静默）、quiet-default（默认调度不给静默）、relay-late / relay-stop（迟到回复照常接力 / 停止后不再派人）。
- 驱动只连主窗口：更新浮层（#52）是第二个 file:// 页面（?noticeOverlay=1），连错会报「Desktop window required」，整套 0 条发出（2026-12-06 修）。
- 「谁来答」五个剧本（coordinator-*、mention-direct、route-by-description）要按专长自动选，剧本里带 `"config": {"routeMode": "score"}`：#70 起新群默认「简单派人」，原因行名字不带 @，匹配写成「匹配「词、词」」（2026-12-06 跟进）。
- 2026-12-09 加（#83 群文件）：假平台回复步骤可带 `media`（如 `data:text/html;base64,…` + name），平台收到的附件名记在 sent 的 `files`；`expect` 新增 `sentFiles`（最后一条收到的附件名）、`fileNotes`（群文件系统行）。剧本 member-files：甲产出 landing.html 并点名乙，乙收到附件、群里出一行「已作附件发给 @乙」。
- 2026-12-09 加（#78 资料来源）：剧本字段 `workspaceDir`（{文件: 内容} 写进临时目录并设为默认项目目录，驱动等新群绑定好）、`openWorkspaceTab`（打开群右栏「工作区」页）；回合 `beforeShot`（截图前在页面执行的表达式）；`expect.workspacePanelIncludes`（「资料」列表要有的文字）。剧本 workspace-sources。SSH 部分用单元测试里的内存 SFTP 假服务器，剧本不连真服务器。
- 管不到的：真平台登录、网页结构变化、代理实网、Windows 自更新，这些仍要真机。
