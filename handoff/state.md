# 当前状态（2026-12-01 13:30 北京）

- 版本：0.18.0 / goxfBuild 15；goxf/portable 最新合并 #41（1dbdcfc，代理池分三步 + 软件默认代理），测试版 v0.18.0-goxf.dev.1dbdcfc（出包中）；上一版 v0.18.0-goxf.dev.d6494b7（#40 右键菜单修复）。
- #41：代理池页 ① 添加（订阅 | 代理 标签，订阅默认）→ ② 列表 → ③ 使用设置（池空锁住）；软件默认代理出厂跟随系统，可选直连 / 池中代理，没分到代理的账号、订阅下载、自更新走它；订阅下载池代理 20 秒 + 系统 60 秒。设计见 decisions.md 2026-12-01。未真机。
- 2026-12-01 合并 #42（441b55a）：goxf-portable.yml 的 upload-artifact 升 v7（Node 24），合并前 CI 5 项全绿。
- 本轮合并：#34 Muse RPC 表 + 原生 idea 卡 + 协议目录快照（6be024e；原始抓包不入仓库，在服务器私有位置）；#39 长聊天性能（屏幕外行 content-visibility、只动最新头像、快捷键按键早退、远距离跳转先瞬跳再逐帧居中）。
- 已真机：0.18.0 旧版自更新后 BotArkData、账号和会话都在（用户 2026-11-30 确认）；开发机单独目录实测 BotArk-Data→BotArkData 迁移成功。
- 未真机：#41（三步布局、默认代理切换与删除后回退、订阅超时）、#24–#28、#35–#36、#34（Muse 额度显示、idea 卡）、#39（长聊天滚动流畅度、搜索/⌘K/引用跳转）；Grok 群聊实时气泡只出文字、文件定稿后才出现；Muse 审批卡不显示（等 perf.log 的 muse-approvals / muse-activity 行）。
- #39 回归已修（#40）：content-visibility 行内 position:fixed 会相对行定位，行内新加浮层要用 portal 挂到 body。
- 已知小风险（#39）：屏幕外行高度为估算，滚动条长度会轻微变化；删掉最后一条后前一个头像保持静止。
- 退回 v0.17.1-goxf 及更早：先退出，把 BotArkData 改回 BotArk-Data。
- 待拆大文件：roomStore.ts、RoomInspectorPanel.tsx、MessageBubble.tsx。
- 下一步：真机验证 1dbdcfc 测试版；下一版待办见 handoff/next.md（Issue #2–#7）。
