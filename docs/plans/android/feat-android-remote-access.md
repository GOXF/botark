> 基线：goxf/portable `f22dc26`（2026-12-06）。用户 2026-12-06 17:07 北京：Tailscale 和服务器中转两种都要做。参考 BytePioneer-AI/codex-host docs/product/web-remote-access.md（LGPL-3.0，只借思路）。

# 手机出门也能连电脑

## 现状
局域网 http + WebSocket 直连（`mobileSyncServer.ts`），配对二维码里列出 Wi-Fi 地址和 Tailscale 100.x 地址；安卓重连时 `probeBestHost` 逐个试。连不上时只显示缓存的最后一份快照。

## 参考项目怎么做（CodexHost）
同一 Wi-Fi（HTTP 明文）、Tailscale IP / Tailscale HTTPS（推荐，只有自己设备）、加密中转（电脑主动连中转，TLS 在电脑上解开）、Cloudflare Tunnel、frp + nginx。都要访问令牌；连接设备页可选方式、二维码带令牌、可重新生成令牌、可一键停止远程访问。

## 方案 A：Tailscale（先做）
1. 电脑设置页「手机连接」显示当前可用方式：Wi-Fi 地址、Tailscale 地址（没装时提示去装）。
2. 电脑新增 Tailscale 地址后提示「重新配对」或自动把新地址推给已配对手机。
3. 安卓连接状态显示当前走的是 Wi-Fi 还是 Tailscale。
4. 真机验证：手机关 Wi-Fi 用流量，经 Tailscale 收发消息。

## 方案 B：服务器中转
1. 服务器（香港，已有 frps + Caddy）新加一个站点，如 `botark-m.haisiku.com`：Caddy 自动 HTTPS → frp → 开发机/用户电脑的同步端口。需要 DNS 记录和服务器改动，**动之前要用户同意并备份 Caddyfile、frps.toml**。
2. 电脑端：配置「公网地址」，配对二维码加入 `https://` 地址；只接受带令牌的请求，失败限速。
3. 安卓：支持 https/wss 地址（现在写死 http/ws），探测顺序 Wi-Fi → Tailscale → 公网。
4. 信任边界：TLS 在服务器 Caddy 解开，服务器能看到内容（服务器是用户自己的）。以后可改成 TLS 在电脑上解开。

## 进度与交接
- 负责：Hark/GOXF · 预计方案 A 代码 2026-12-06 19:30 北京，方案 B 代码 21:00 北京（服务器部分等用户同意）
- 2026-12-06 方案 A 代码完成（依赖 #88，已 merge 进本分支）：电脑端地址带类型（wifi/tailscale/other）、30 秒重扫、变化时 WS 推 `hosts`（连上时也推一次；旧客户端忽略未知类型）；设置页分行显示 Wi-Fi / Tailscale 地址，无 Tailscale 时一行提示；安卓存 `hosts` 进 candidateHosts（新地址在前、旧地址保留、最多 8 个）、状态文案显示 Wi-Fi / Tailscale、切网络 0.8 秒后重新 probeBestHost（探测顺序 Wi-Fi 优先）。
- 等真机：手机关 Wi-Fi 用流量，经 Tailscale 收发消息；电脑运行中新装 Tailscale，30 秒内手机免重新配对拿到新地址。
- 2026-12-06 方案 B 客户端代码：电脑端手机同步开着且填了「中转口令」时跑 frpc（tcp，服务器 18792 → 本机同步端口，TLS 连 frps:7000，口令只经环境变量交给 frpc、本机用 safeStorage 加密存）；frpc 按需下载官方 frp 0.72.0（Windows amd64/arm64，SHA-256 固定校验）到 userData/frpc/0.72.0/，不进仓库；设置页「服务器中转」显示 已连/连接中/未填口令/失败原因 和口令输入框；配对码和 hosts 推送多一项 `wss://botark-m.haisiku.com`（kind: relay）；安卓认 relay（文案「中转」、https/wss 地址、排在 Wi-Fi/Tailscale 之后），走中转时每分钟查一次直连、能连就切回。测试：mobileSyncRelayConfig.test.ts、mobileSyncServer.relay.test.ts（未配对请求一律 401）、RelayRoutingTest.kt。
