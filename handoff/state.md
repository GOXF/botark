# 当前状态（2026-12-18 19:40 北京）

- 版本：0.22.0 / goxfBuild 15；安卓 versionCode 23（0.22.0）。正式版未发（下一个是 v0.22.0-goxf.16，要用户同意）。
- goxf/portable 最新：#125 合并（1fc35d1，2026-12-18 19:36 北京，merge 保留上游提交）＝同步上游 v0.22.0（qybaihe/botark d45490e），落后上游 0。合并即出便携测试版（测试通道）。PR CI 7 项在 61a0b30 全绿。
- 本次取舍：手机同步两套能力合一（GOXF open-platforms/sessions-widgets/mcp-control 走 X-BotArk-Caps 头，上游 orca-platform-v1/room-create-v1 走 caps 查询，服务端都认；补丁只给能力全的端）；gemini、external 照旧上手机；Orca 改为跟上游同步到手机；Gemini Web 只在电脑端、群聊附件按纯文本；手机建群吸收（GOXF 允许 Gemini 进群）；侧栏保留我们的分组拖拽与重命名（上游 #141 SectionHeader 测试跳过并注明），吸收 BotListItem 重命名焦点修复。
- 冲突 Issue #124 已关；手动触发 Sync upstream 验证。
- fast 增量任务遇基线带 app.asar.unpacked 会红，绕法：推带 [full build] 的空提交（已记 LESSONS）。

## 未真机验证
- #125：① 安卓增量同步与 Orca bot、手机新建协作群；② Gemini Web 登录与对话；③ 侧栏分组拖拽、重命名仍正常。
- #120：① 旧数据升级——上游把工作区存储改成分片，先备份 BotArkData 再用测试版试；② 安卓增量同步：单聊、群聊、选项按钮、撤回；③ Hark 群聊成员跑超过 12 分钟不被判超时。
- 更早未真机的合并（#43–#49、#52–#59、#88–#103 等）见 log.md 各条「未真机」。

## 待办 / 需用户点头
- 改应用 id（GX-003，未做）。
- 已关闭被取代的 #117、#119。
- 其余见 next.md。
