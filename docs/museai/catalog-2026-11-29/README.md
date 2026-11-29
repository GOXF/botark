# Muse 协议目录（2026-11-29 快照）

来源：用户在已登录 Muse 网页里用 Codex 抓取的网页前端注册表与运行记录（1,485 个公开脚本）。这是网页内部协议快照，不是官方 SDK；随时可能变。

## 这里有什么（只放通用内容）
| 文件 | 内容 |
|---|---|
| API-CATALOG.md | 传输规则、参数编码、各模块说明（链接到下面的精简 JSON） |
| rpc-endpoints.json | 451 条 RPC 映射：method / httpMethod / path / service / noiseOnly / 超时 / 参数名与位置 / 观察到的状态码。去掉了源码摘录 |
| render-kinds.json, COVERAGE.md | 35 种回复渲染类型、字段提示、哪些有真实样本 |
| live-events.json | 网页 chat.subscribe 的 22 个实时事件处理器 |
| next-actions.json | 27 个 Next.js server action id（额度读取用其一） |
| direct-http-paths.json | 网页直接 fetch 的 /api/... 路径 |

原始抓包（含聊天内容、会话 ID、个人数据）**不放这个公开仓库**，保存在私有位置；COVERAGE.md 里指向 samples/ 的链接在这里打不开。

## 和 BotArk 的核对结果（2026-11-29）
- **RPC 表**：`src/main/muse-native/methods.ts` 原有 371 条，按本目录补到 459 条（新增 66 条，旧条目保持不动）。`session.*` 网页写 `/session/*`，我们写 `/api/session/*`，网关两种都会自动切换，未改。
- **实时回复**：线程的 delta 只推给带 `session_id` 的 chat.subscribe（#32 已改）。
- **实时事件**：我们处理 message.user / delta.message_start / text_append / message_done / placeholder / presentation / tool_* / agent.status / message.assistant。**未处理**：widget.state_updated、delta.message_removed、message.user_metadata_updated、reactions.updated、pin.updated、model.updated、model_lock.updated、task.status、delta.marker、sxs.started/ready/resolved。
- **渲染类型**：35 种里，image_options、browser_task、video、audio、idea（原生单卡）及 15 类通用信息卡已接（#32、#33 及后续）。
- **额度**：Next Action `406cd444…9499` 仍在网页注册表里，未变。`/api/hatch/subscription`、`/api/hatch/usage` 已不在网页直连列表，仅作为额度探测的兜底候选保留。
