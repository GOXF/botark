# 当前状态（2026-11-30 22:40 北京）

- 版本：0.18.0 / goxfBuild 15；goxf/portable 最新合并 #38（73446a3），测试版 v0.18.0-goxf.dev.73446a3（出包中）。
- 进行中：#34（Muse RPC 表 / idea 卡）开着，非草稿。
- 本轮合并：#37 同步上游 v0.18.0；#38 便携版改用上游实现，旧 BotArk-Data 启动时自动改名 BotArkData（规则见 decisions.md 2026-11-30）。
- 未验证（都没上真机）：#24–#28、#35–#38。重点：旧数据目录自更新到 0.18.0 后账号/会话还在；Grok 群聊实时气泡只出文字，文件定稿后才出现；Muse 审批卡不显示的原因（等 perf.log 的 muse-approvals / muse-activity 行）。
- 退回 v0.17.1-goxf 及更早：先退出，把 BotArkData 改回 BotArk-Data。
- 待拆大文件：roomStore.ts、RoomInspectorPanel.tsx、MessageBubble.tsx。
- 搁置：长聊天性能修复（做了一半，有搜索跳转不滚动回归，等用户「开工」）。
- 下一步：真机验证 v0.18.0 测试版；下一版待办见 handoff/next.md。
