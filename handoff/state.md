# 当前状态（2026-12-01 11:05 北京）

- 版本：0.18.0 / goxfBuild 15；goxf/portable 最新合并 #40（d6494b7，右键菜单跑偏修复），测试版 v0.18.0-goxf.dev.d6494b7（出包中）；上一版 v0.18.0-goxf.dev.db435aa。
- 本轮合并：#34 Muse RPC 表 + 原生 idea 卡 + 协议目录快照（6be024e；原始抓包不入仓库，在服务器私有位置）；#39 长聊天性能（屏幕外行 content-visibility、只动最新头像、快捷键按键早退、远距离跳转先瞬跳再逐帧居中）。
- 已真机：0.18.0 旧版自更新后 BotArkData、账号和会话都在（用户 2026-11-30 确认）；开发机单独目录实测 BotArk-Data→BotArkData 迁移成功。
- 未真机：#24–#28、#35–#36、#34（Muse 额度显示、idea 卡）、#39（长聊天滚动流畅度、搜索/⌘K/引用跳转）；Grok 群聊实时气泡只出文字、文件定稿后才出现；Muse 审批卡不显示（等 perf.log 的 muse-approvals / muse-activity 行）。
- #39 回归已修（#40）：content-visibility 行内 position:fixed 会相对行定位，行内新加浮层要用 portal 挂到 body。
- 已知小风险（#39）：屏幕外行高度为估算，滚动条长度会轻微变化；删掉最后一条后前一个头像保持静止。
- 退回 v0.17.1-goxf 及更早：先退出，把 BotArkData 改回 BotArk-Data。
- 待拆大文件：roomStore.ts、RoomInspectorPanel.tsx、MessageBubble.tsx。
- 下一步：真机验证 db435aa 测试版；下一版待办见 handoff/next.md（Issue #2–#7）。
