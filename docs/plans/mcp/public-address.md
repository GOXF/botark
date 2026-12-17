# MCP 公网地址：临时 / 固定（ngrok）/ 自定义

用户 2026-12-17 10:35–10:43 北京定：要做，先开草稿方案 PR。未写代码。

## 要解决的问题（基于 goxf/portable a38a9c8）
BotArk 现在有三处把 MCP / 网页对外发布，各走各的：

| 入口 | 代码 | 对外方式 | 认证 |
|---|---|---|---|
| 调度连接器（ChatGPT / Dot 调 Grok Bot） | `src/main/mcp/dispatchIpc.ts`、`dispatchServer.ts` | cloudflared 快速隧道，`*.trycloudflare.com`，每次启动都变 | Bearer（只存哈希，令牌只在内存，重启后要重新生成） |
| 工作区门户（给 Hark 等用的网页） | `src/main/mcp/workspacePortal.ts` | 同上，每次都变 | 查询串 / 表单 token |
| MCP 控制入口（#96） | `src/main/mobileSync/mcp/mcpHttp.ts` | 手机同步端口；Wi-Fi / Tailscale / #95 frpc 中转，域名写死 `botark-m.haisiku.com` | Bearer |

痛点：
1. 临时地址每次变，ChatGPT / Dot 里要反复删了重加；令牌重启也要重填。
2. **ChatGPT 网页添加自定义 MCP 只支持 OAuth、不认证、两者混合，不能发自定义 Bearer / API Key**（OpenAI 文档：developers.openai.com/api/docs/guides/custom-mcp-server、plugins/build/auth）。`DispatchMcpSettingsPanel` 第 2 步「认证选 Bearer token」按现在的 ChatGPT 做不到。Dot 也在 chatgpt.com 下，大概率一样（待真机确认）。
3. 不能填自己的域名 / 反代；#95 中转域名写死，别人用不了。
4. 自己在设置里加的 MCP 服务（stdio / HTTP / SSE）只能给 BotArk 内部 Bot 用，不能对外发布。

## 方案

### 1. 「公网地址」三选一（全局一个设置，三个入口共用）
| 选项 | 地址 | 用户要做什么 | 实现 |
|---|---|---|---|
| 临时（现有） | 每次变 | 什么都不用 | 保留 `cloudflaredTunnel.ts` |
| **固定 · ngrok（推荐）** | 账号自带的 `*.ngrok-free.dev` 开发域名，永久不变、不能改名 | 免费注册 ngrok，粘一次 authtoken | `@ngrok/ngrok` Node SDK；不行就退回调 ngrok 二进制（同 `cloudflaredBinary()` 的找法） |
| 自定义 | 用户自己的公网地址，例如 VPS 上 frp + Caddy / nginx、Cloudflare 命名隧道、Tailscale Funnel | 填公网基地址；可选填一条启动命令 | BotArk 只监听 127.0.0.1，做连通测试 |

ngrok 免费额度（ngrok.com/docs/pricing-limits/free-plan-limits，2026-12 查）：每月 1 GB 流量、2 万次 HTTP 请求、最多 3 个在线端点、每分钟 4000 次；免费版只能用分配的开发域名。浏览器警告页只拦浏览器 UA 的 GET，MCP 的 POST、SDK 请求不受影响；工作区门户是网页，每个域名每 7 天会见一次警告页。

细节：
- authtoken 用 safeStorage 加密存 userData，不写明文；日志脱敏。
- `@ngrok/ngrok` 是原生模块：electron-builder 要 `asarUnpack`，各平台预编译包要打进去；打包验证不过就用二进制方案（首次使用时下载固定版本 + sha256 校验，同 #95 frpc 的做法）。
- 隧道连接走用户已配的代理（国内直连 ngrok / Cloudflare 都可能不稳）；ngrok 支持 proxy_url。
- 自定义模式：
  - 「基地址」如 `https://mcp.example.com`，BotArk 拼出各入口路径。
  - 可选「启动命令」（如 `frpc -c ...`），BotArk 托管进程、随开随关；不填就认为用户自己保证转发。
  - 本地监听端口可固定（默认随机），方便反代配置；界面显示「把 https://你的域名 转发到 127.0.0.1:端口」。
  - 连通测试：BotArk 生成一次性探针路径，从公网地址 GET 一下，看能否回到本机。
  - #95 中转的写死域名改为「自定义」的一个预设，别人可以换成自己的。

### 2. 一个本地网关，按路径分流
免费 ngrok 只有一个域名，所以本地起一个网关（一个端口、一条隧道）：
- `/mcp/<key>` → 调度连接器
- `/control/<key>` → MCP 控制入口（#96）
- `/portal/<key>` → 工作区门户
- `/mcp/s/<服务名>/<key>` → 用户勾选「对外发布」的自加 MCP 服务（第二期）
三个入口各自开关，默认全关；只开了的路径才响应，其他一律 404。

### 3. 认证改成 ChatGPT 能用的方式
- 第一期：**路径密钥**，地址形如「基地址 /mcp/ 32 字节随机串」，ChatGPT / Dot 里选「不认证」。本地只存哈希、常量时间比较，失败计数沿用 `AuthFailureLimiter`。「换钥匙」= 换地址，旧的立刻失效。
- Bearer 头继续支持，给 Codex、Claude、Cursor、Hark 这类能发头的客户端；二选一都能过。
- 密钥持久化（加密存），重启不变，注册一次就长期可用。
- 保留现有护栏：只暴露勾选的智能体、每次委派可弹窗确认、空闲自动关。地址固定后，关掉只是暂时连不上，再开还是同一个地址。
- 第三期（可选）：本地最小 OAuth（动态注册 + PKCE + 刷新令牌），ChatGPT 里选 OAuth，BotArk 弹窗「允许」即绑定，地址里不再带密钥。

### 4. 自加 MCP 服务对外发布（第二期）
- MCP 设置里每个服务多一个「对外发布」开关，默认关；开启时二次确认，提示 stdio 服务会在本机执行命令。
- 网关把 Streamable HTTP 请求转给对应服务（stdio 服务由 hub 代为桥接）；每个服务独立密钥。
- 可选「只读」：只放行名称不含 write / delete / exec 等的工具（按工具名白名单，用户可改）。

### 5. 设置向导（方便选、方便注册）
1. **选方式**：临时 / 固定（ngrok）/ 自定义，各一句话说明区别和要做的事。
2. **ngrok**：「去注册」用系统浏览器打开 ngrok 注册页 →「打开 authtoken 页」→ 粘贴 →「测试」，成功直接显示固定地址。
3. **自定义**：填基地址（可选启动命令、固定端口）→ 显示反代配置示例（Caddy / nginx / frpc 各一段）→「测试」。
4. **选要发布的入口**：调度连接器 / MCP 控制 / 工作区门户 / 自加服务。
5. **注册到客户端**：按客户端给现成内容一键复制
   - ChatGPT / Dot：地址 +「认证选不认证」+ 建议指令；按钮在对应账号分区打开 ChatGPT 插件页。
   - Claude / Cursor / Codex / Hark：生成带 headers 的 JSON 配置片段。
6. **状态**：在线 / 离线、最后一次被调用时间、本月请求数（本地计数，ngrok 快到 2 万提醒）。

## 分期
- **第一期（非界面）**：隧道提供方抽象（temporary / ngrok / custom）、ngrok 接入、自定义地址与连通测试、路径密钥、密钥持久化、修正 ChatGPT 设置说明文案。
- **第二期**：统一网关（三个入口 + 自加服务发布）；设置向导界面（先出效果图，用户说「开工」再写）。
- **第三期**：本地 OAuth。

## 不做 / 暂缓
- OpenAI Secure MCP Tunnel：官方、地址也固定，但要 Platform 组织隧道权限和运行时 API 密钥，普通用户门槛高；以后可作高级选项。
- 不替用户注册 ngrok 账号，不在 ChatGPT 里自动点按钮注册连接器。
- 不默认开放任何入口。

## 待真机确认
- Dot 添加 MCP 的入口和认证选项是否和 ChatGPT 一样。
- 用户网络直连 ngrok 是否稳定，需不需要走代理。
- `@ngrok/ngrok` 在 Electron 打包后能否加载。

## 进度与交接
负责：Hark · 2026-12-17 11:35 北京 用户说「开工」，一期非界面部分已完成，见下。
- [x] 1 隧道提供方抽象 + ngrok（`src/main/publicAddress/tunnels.ts`）
- [x] 2 自定义地址 + 连通测试（`tunnels.ts` 的 custom、`probe.ts`）
- [x] 3 路径密钥 + 持久化 + 文案修正（`store.ts`、`dispatchServer.ts`、`dispatchIpc.ts`、设置页第 3 步）
- [x] 4 统一网关（2026-12-17 二期：调度连接器 /mcp、MCP 控制 /control、工作区门户 /portal/<id>）
- [ ] 5 自加服务对外发布（推迟，见二期「没做」）
- [x] 6 设置向导（效果图 m122w-* 用户 11:54 说「开工」，已按图实现）
- [ ] 7 本地 OAuth（可选）

### 一期做了什么
- **公网地址设置**（`src/shared/publicAddress.ts`、`src/main/publicAddress/store.ts`）：方式 temporary / ngrok / custom，存 `userData/botark-public-address.json`（0600）。ngrok authtoken 和路径密钥用 safeStorage 加密；钥匙串不可用时只放内存（重启失效），状态里 `secretsPersisted=false`。
- **隧道**（`tunnels.ts`）：
  - 临时：沿用 cloudflared 快速隧道。
  - ngrok：**改用 ngrok 程序而不是 `@ngrok/ngrok` SDK**——不加原生依赖、不碰打包；找法同 cloudflared（resources/bin、userData/bin、PATH）。authtoken 走 `NGROK_AUTHTOKEN` 环境变量，不出现在进程参数里。从 JSON 日志读「started tunnel」的地址；常见错误码翻成中文（token 无效、账号已在别处在线、域名不属于账号、连不上服务器）。可选填固定域名（`--url`），不填用账号默认开发域名。
  - 自定义：填基地址；可选一行启动命令（不经过 shell，按空格和引号拆参数），1.5 秒内退出算失败；可固定本地端口方便反代。
- **连通测试**（`probe.ts`）：本地在 `/.well-known/botark-probe/<一次性随机串>` 应答，再从公网地址 GET，带 `ngrok-skip-browser-warning` 头。连接器开着就测它；没开就临时起探针服务 + 隧道，测完关掉。区分超时、HTTP 错误、「有回应但不是这台电脑」。
- **路径密钥**（`dispatchServer.ts`）：`/mcp/<43 位密钥>` 不用请求头也能进（给 ChatGPT / Dot 选「不认证」）；`/mcp` 仍要 Bearer。密钥按哈希常量时间比较，错了一律 404。密钥加密持久化，重启后地址不变（ngrok / 自定义模式下整个地址就固定了）。
- **IPC**（`dispatchIpc.ts`，新 op）：`setPublicAddress`、`setNgrokAuthtoken`（传 null 清除）、`rotatePathKey`（旧地址立刻失效）、`testPublicAddress`。状态多了 `publicAddress`、`pathKeyPersisted`、`runtime.bearerUrl`、`runtime.mode`、`test`。连接器开着时改方式会先停掉，提示重新开启。开启确认弹窗按方式显示说明。
- **文案**：设置页第 3 步改为「认证选『不认证』，地址里已带专属密钥；能填请求头的客户端可用 Bearer + /mcp」；地址标签改为「HTTPS MCP 地址（含专属密钥）」。
- 测试：新增 `src/main/publicAddress/publicAddress.test.ts`（13 个），`dispatchIpc.test.ts` +5，`dispatchServer.test.ts` +2。

### 一期没做 / 注意
- 现在还**没有界面能选 ngrok / 自定义**（第二期向导，先出效果图）；后端和 IPC 已就绪，默认仍是临时方式，行为和以前一样，只是地址多了密钥。
- ngrok 程序不随包附带，要用户自己装或放进 userData/bin；首次使用自动下载 + sha256 校验留到第二期（同 #95 frpc 做法）。
- 隧道暂不走 BotArk 代理设置；国内网络不稳时再加（ngrok 支持 proxy_url）。
- 工作区门户、#96 MCP 控制还没接公网地址（第二期统一网关）。
- 门槛：渲染端 typecheck、electron-vite build 通过；vitest 见 PR。沙箱 node_modules 缺 `ssh2`，主进程 typecheck 和 4 个 mcp 测试文件因此报错，与本改动无关。

### 真机验收步骤（一期）
1. 设置 → Dot MCP 连接器，勾一个 Grok 智能体，点「开启连接器」。地址应形如 `https://xxx.trycloudflare.com/mcp/一串密钥`。
2. ChatGPT / Dot 添加自定义 MCP，填这个地址，认证选「不认证」，能列出智能体、委派任务。
3. 停止再开启：临时方式的域名会变，但末尾密钥不变；重启 BotArk 后密钥也不变。

### 二期做了什么（2026-12-17 12:10 北京）
- **统一网关**（`src/main/publicAddress/gateway.ts`、`sharedGateway.ts`）：一个本地监听 + 一条隧道，按路径前缀最长匹配分给各入口；没挂上的路径一律 404；连通测试探针在网关层应答。最后一个入口摘下时整体关闭；换方式时整体停掉并通知各入口。本机计数本月请求数和收到的字节数（`userData/botark-public-usage.json`）。
- **调度连接器**：`dispatchServer.ts` 拆出 `createDispatchMcpHandler`，`dispatchIpc.ts` 改为挂到网关 `/mcp` 下（不再自己起服务和隧道）；行为、地址格式、确认弹窗不变。
- **MCP 控制**（`src/main/mobileSync/mcp/mcpPublish.ts`）：「对外发布」里开了、且手机同步在运行时挂到 `/control`。`/control` 仍要 Bearer（MCP 控制口令）；`/control/<路径密钥>` 给只能「不认证」的客户端，密钥对了才代填口令转给 #96。开关开着就一直在线（不设空闲超时）；网关断开后 5 秒 / 30 秒 / 2 分钟重连三次。
- **工作区门户**：「对外发布 → 工作区门户」开着时，门户挂到 `/portal/<随机 id>`（仍要门户自己的随机口令），不再单独起 cloudflared；关着时沿用原来的临时隧道。编辑表单改为相对路径，前缀下也能保存。
- **设置页「对外发布」**（`PublicGatewaySettingsPanel.tsx`，新 IPC `botark:public-gateway`）：选方式；ngrok 四步（找程序 / 注册 / 粘 authtoken / 保存并测试），配好后显示固定地址、更换 authtoken、指定域名、本月用量；自定义填基地址、启动命令、本地端口，附 Caddy / nginx / frpc 示例；三个入口开关；按客户端给地址（ChatGPT / Dot 带密钥地址、Claude / Cursor / Codex 的 mcp.json 片段由主进程写剪贴板，令牌不进渲染进程、Hark 说明）。Dot MCP 连接器页加了跳转链接。
- 测试：`gateway.test.ts` 10 个（路由、探针、停止通知、隧道失败不留挂载、MCP 控制路径密钥代填）；门户集成测试 +1（挂在网关前缀下浏览、保存、关闭后网关停）。

### 二期没做 / 与效果图的出入
- **ngrok 自动下载没做**：ngrok 官方下载页不给固定版本的校验值，做成「下载 + 校验」需要钉版本和各平台哈希，先改成「打开下载页 + 选择已下载的程序」（复制到 userData/bin）。
- 效果图里的「恢复默认中转（botark-m.haisiku.com）」按钮没做：#95 中转是手机同步自己的 frp 配置，接进来要改 #95，单独再说。
- 「本月用量」只显示本机计数，不写 ngrok 额度上限（官方额度会变，没有核实）。
- 自加 MCP 服务对外发布推迟（需要先定每个服务的认证方式）。
- 隧道仍不走代理设置。

### 真机验收步骤（二期）
1. 设置 → 对外发布：选「固定 · ngrok」，按四步装好程序、粘 authtoken、点「保存并测试」，应显示「测试通过」和固定地址。
2. 打开「调度连接器」开关（先在 Dot MCP 连接器里勾智能体）：「添加到客户端 → ChatGPT / Dot」出现 `…ngrok-free.dev/mcp/密钥`，在 ChatGPT 选「不认证」能用。关掉再开、重启 BotArk，地址不变。
3. 开「手机同步」，再打开「MCP 控制」开关：出现 `…/control/密钥`；Claude / Cursor 用「复制（含令牌）」的 mcp.json 能连上。
4. 打开「工作区门户」开关，在群聊里发布门户：链接应是同一个域名下的 `/portal/…`，能浏览、能保存（仍逐次确认）。
5. 改成「自定义」或「临时」：已开的入口停下，MCP 控制自动用新地址重连。
