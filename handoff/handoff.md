
### 2026-11-29 17:40 北京
- 已合并 #32（d47b765，squash），依据用户 Codex 抓包（沙箱 /workspace/work/muse-cap，不入库）：
  - 根因：Muse 只把线程 delta 推给带 session_id 的 chat.subscribe；streamChat 每轮开会话订阅（after_stream_seq=全局通道最新 seq），修实时回复收不到、Muse turn timed out、浏览器卡停在工作中。
  - image_options：delta.presentation payload 本身是组件，现可显示；点图 = widgets.state.set {selectedIndex, selectedPath} + chat.stream in_reply_to/reply_to_target{type:image}，文字「选项N」。
  - 浏览器卡截图：latest_screenshot sandbox://workspace/.hatch-browser/… 作 previewSrc 走 fs.raw。chat.stream 加 timezone。
  - 抓包里的接口路径与 methods.ts 一致。
- 测试版 v0.17.1-goxf.dev.d47b765。未真机。
- 待做：「打开预览」接 browser_task.get/present 画布；多选图片卡；chat.ts 978 行、botStore.ts 3551 行待拆。
