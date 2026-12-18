> 基线：goxf/portable `ce363a3`（2026-12-06）；进度按 `f22dc26`（2026-12-06）更新。
> 接手的 AI 照仓库 AGENTS.md 做：桌面端改动跑 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；安卓端跑 `cd android/BotArk && ./gradlew :app:testDebugUnitTest :app:assembleDebug`；界面改动先出效果图（skills/ui-mock），用户说「开工」才写。
> 负责人：待认领（用户 2026-12-06 指定由其他 AI 开发）。认领时把 PR 正文「负责」一行改成自己的 `<工具>/<账号> · 预计 <北京时间>`。

# 安卓版 BotArk（手机端）

## 为什么要做
用户手机是安卓。现在手机端用不了 BotArk：仓库里虽然有安卓代码，但从没出过安装包，也没跟上自用版的改动。

## 现状（2026-12-06 读代码）
- `android/BotArk/`：上游写的 Jetpack Compose 原生 App（Kotlin，Android 8.0+，约 5800 行），包名 `com.qybaihe.botark`。功能：扫码配对桌面、同步 Bot 列表和消息、手机上发消息/停止/新会话、一键批准工具调用、离线加密包 `.botark-sync`、Hermes 直连。
- 上游 Releases（v0.16.0–v0.18.0）**没有 APK**，本仓库 CI（`.github/workflows/*.yml`）也**没有安卓构建**。
- 桌面端同步服务：`src/main/mobileSync/mobileSyncServer.ts`（默认端口 19472，局域网 / Tailscale，Bearer 令牌，WebSocket 推快照和增量），协议在 `src/shared/mobileSync.ts`，渲染层在 `src/renderer/src/services/mobileSyncBridge.ts`、`components/mobile-sync/MobileSyncSettingsPanel.tsx`。
- 协议缺口：
  - `MobilePlatformId` 没有 `gemini`、`external`（自用版新增的平台和外部成员）。
  - **完全没有群聊**（`mobileSync*` 里没有 room）。
  - 同步是整份快照 + 增量事件，没有序号，断线重连靠重新拉整份快照。
- iOS（`ios/BotArk/`）用同一协议，改协议必须保持 iOS 旧版能连。

## 进度（2026-12-06 按 `f22dc26` 核对）
| 阶段 | 状态 | 在哪 |
|---|---|---|
| P0 能装能连 | **已合并** | #87：CI 出 APK（`ci.yml` debug APK、`goxf-portable.yml` 的 `android-apk` / `android-publish`）、包名 `com.goxf.botark`、App 内检查更新（`GoxfUpdateChecker.kt`）。PR 里 4 项勾了 2 项，真机配对验收未记录 |
| P1 跟上桌面单聊 | 进行中 | #88（9/13，效果图阶段） |
| P1 之后的单聊补齐 | 方案 / 草稿 | #92 第一批（叠在 #88 上）、#93 第二批、#94 第三批 |
| P2 群聊同步 | 未开始 | — |
| P3 中转服务器 | 方案 | #95 Tailscale + 服务器中转（原列为「以后再说」） |

## 分阶段

### P0 能装能连（已由 #87 合并，以下保留作记录）
1. **CI 出 APK**：在 `goxf-portable.yml` 发测试版时一并构建 APK，作为同一个 Release 的附件（`BotArk-<版本>-android.apk`）。签名：先用 debug 签名能装就行；正式签名的 keystore 放 GitHub Secrets，**不进仓库**，要用户同意后再加。
2. **包名**：改成 `com.goxf.botark`（或用 `applicationIdSuffix`），可以和上游版共存，避免覆盖。
3. **App 内检查更新**：读 GOXF/botark 的 Release，有新 APK 就提示下载安装（Android 需「允许安装未知来源」，第一次要引导）。
4. **配对 Windows 便携版**：在开发机上用测试副本（单独 `--user-data-dir`，不碰用户自己的 BotArk）开同步，手机扫码连上。Windows 防火墙首次会拦 19472，桌面端在开同步时提示放行；不在同一 Wi-Fi 时走 Tailscale。
- 验收：手机装上 APK，扫码连上测试副本，看到 Bot 列表，能发一条消息并收到回复（**用测试账号，不用用户的真实账号**，测前先问用户）。

### P1 跟上桌面单聊
1. 协议加 `gemini`、`external` 平台和图标；未知平台显示通用图标而不是崩。
2. 消息里的文件 / 图片：用文件卡片显示（对齐桌面 #64 的 `goxfOpenFile` 规则：html / pdf / zip 交给系统打开，exe 等可执行文件不直接打开，只放行 http(s) 链接）。
3. 送达状态（发送中 / 已送达 / 失败 / 没回复）对齐桌面。

### P2 群聊同步（核心，桌面和手机各一个 PR）
借鉴 CodexHost 的思路：**桌面是唯一后台，手机只是一个视图**。
1. **桌面端协议 PR**（TypeScript，跑桌面门槛）：
   - `MobileSyncedRoom { id, title, members[{botId,name,platformId}], routeMode, paused?, running? }`。
   - 群消息带单调递增的 `seq`；手机端记每个群的游标，重连发 `sinceSeq`，桌面只补差额（超过上限时只给最近一段 + 「前面省略 N 条」）。
   - 手机命令：`room-send { roomId, text, mentions? }`、`room-stop`、`room-pause` / `room-resume`（依赖 #75）。命令走桌面现有 `submitBrief` 等入口，不在手机端另写调度逻辑。
   - `version: 2` + 能力标记（如 `capabilities: ['rooms']`）；iOS 旧版不认就照旧只同步单聊。
2. **安卓 PR**：群列表、群聊天页（成员头像、@ 选人、谁在回复、停止 / 暂停按钮）。**先出效果图**。
- 验收：桌面测试副本开一个 3 人群，手机上发「@A 写个大纲」，桌面和手机同时看到 A 的回复；手机断网 1 分钟再连，消息不缺不重。

### P3 以后再说（本 PR 不做）
- 不在同一网络又没有 Tailscale 时的中转服务器（要动服务器，需用户同意）。
- 推送通知（无 Google 服务的手机要另想办法）。
- 手机上的 CDP / 网页增强。

## 拆 PR 建议
| PR | 内容 | 门槛 |
|---|---|---|
| ~~goxf/feat-android-apk-ci~~ | P0（已合并 #87） | — |
| goxf/feat-android-desktop-parity | P1 | gradle；桌面若动协议加桌面门槛 |
| goxf/feat-mobile-sync-rooms | P2 桌面端协议 | 桌面三项门槛 + mobileSyncServer 单测 |
| goxf/feat-android-rooms | P2 安卓界面（效果图后） | gradle |

## 要问用户的
1. 手机型号和安卓版本（决定最低 API 和测试机）。
2. 手机和开发机平时在不在同一个 Wi-Fi，有没有装 Tailscale。
3. ~~包名是否同意改成 `com.goxf.botark`~~（#87 已改）。
4. P0 真机验收（手机扫码连测试副本、收发一条）是否已做过。

## 红线（摘自 AGENTS.md）
- 测试用桌面测试副本 + 自己的 `--user-data-dir`，不碰用户自己的 BotArk 和 BotArkData。
- 不用用户真实账号发消息，测前先问。
- 签名 keystore、令牌不进仓库，也不贴到聊天里。
