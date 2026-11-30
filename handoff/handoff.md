
### 2026-11-29 17:40 北京
- 已合并 #32（d47b765，squash），依据用户 Codex 抓包（沙箱 /workspace/work/muse-cap，不入库）：
  - 根因：Muse 只把线程 delta 推给带 session_id 的 chat.subscribe；streamChat 每轮开会话订阅（after_stream_seq=全局通道最新 seq），修实时回复收不到、Muse turn timed out、浏览器卡停在工作中。
  - image_options：delta.presentation payload 本身是组件，现可显示；点图 = widgets.state.set {selectedIndex, selectedPath} + chat.stream in_reply_to/reply_to_target{type:image}，文字「选项N」。
  - 浏览器卡截图：latest_screenshot sandbox://workspace/.hatch-browser/… 作 previewSrc 走 fs.raw。chat.stream 加 timezone。
  - 抓包里的接口路径与 methods.ts 一致。
- 测试版 v0.17.1-goxf.dev.d47b765。未真机。
- 待做：「打开预览」接 browser_task.get/present 画布；多选图片卡；chat.ts 978 行、botStore.ts 3551 行待拆。

### 2026-11-29 18:10 北京
- 已合并 #33（5235e19，squash），依据用户的 Muse 协议目录（沙箱 /workspace/work/muse-cat，不入库）：
  - video/audio：data.videos[] / data.audio 的 sandbox 媒体描述读成媒体，聊天内播放。
  - 新 rich widget `info_card`（MuseInfoCard.tsx）：external_link、avatar_share、navigation、internal_link_action_card + 11 类仅源码类型；只接 https 链接，在账号分区打开，否则打开 Muse 网页会话；这些卡的 display_text 不再当正文（presentationOwnsText）。mock v26-muse-cards。
- 测试版 v0.17.1-goxf.dev.5235e19。未真机。
- 接口：目录 451 条 vs methods.ts 371 条，缺 83 条为未做功能（peers/spaces/voice/travelers 等）。

### 2026-11-30 13:00 北京
- 已合并 #35（11c977a，squash）：Hark 新版安全表单（secure_screen，`secret.type` api_key 类）的钥匙请求在卡片里直接填写；说明文字读 text/markdown 等组件；输入框占位用表单的 label；旧格式「钥匙」也认。保存仍走 `POST /secrets {type:api_key, fields:{apiKey}}` + tool-response `{secretId}`。
- hark-frames.log 现在记录 `snapshot.asks` 和 ask 补丁（`redactAsks` 抹掉填写内容）。
- 未确认：无真实 api_key 表单样本；真机若失败，从新日志取样本校字段。测试版 v0.17.1-goxf.dev.11c977a。

### 2026-11-30 13:30 北京
- 已合并 #36（0a26c99，squash）：Muse 连发时被新消息接替的旧消息不再报「等待回复时出错」（`deliveryAfterError` 认格式化后的「已被后续新消息替代」，已送达即 sent）。
- Muse 站点分享审批（允许一次/总是允许/拒绝）BotArk 不显示，原因未确认。新增 `main/muse/museApprovalDiag.ts`：perf.log 记 `muse-approvals`（快照变化时）、`muse-activity`（状态码变化时）；状态码一变就重读审批。
- 下一步：真机再遇到时取 perf.log 这两类行，按样本接审批卡。测试版 v0.17.1-goxf.dev.0a26c99。未真机。
