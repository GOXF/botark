> 基线：goxf/portable `737c6ea`（2026-12-04）。来源：Hark 协作群聊体检（2026-12-04 说明书第 12 节）。
> 这是方案稿，代码还没写。接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动先出效果图（skills/ui-mock），用户说「开工」再写代码。Muse 相关真机测试由用户自己做。

# 失败分类：替代过宽的 isQuotaError

## 问题
- `rooms/roomCoordinator.ts:148` `isQuotaError` 的正则含「上限、限额、credits、limit reached」等词。本应用自己的报错（例如 roomStore 里的「已达 N 轮上限」）、平台的「消息长度上限」、「上传文件超出限额」都会被判成「额度不足」，群里显示「总控 @X 额度不足」，误导用户。
- 只有两类：quota / error。用户看不出是该等一会儿（限流）、该重新登录（登录过期）、还是账号被限制。
- `nextSeat`（同文件 156 行起）在总控和备用都失败后，取 `rankResponders(...).ranked[0]`；打分可能是 0，等于随机挑一个成员接手。

## 参考思路
外部项目把失败分成四类：限流 RATE_LIMIT、账号受限 ACCOUNT_RESTRICTED、登录过期 AUTH_REQUIRED、网页/临时错误 WEBSITE_ERROR。只借分类，不借「多账号切号」。

## 改法
1. 新增 `rooms/failureKind.ts`：`classifyFailure(detail, source)` 返回 `'quota' | 'rate-limit' | 'auth' | 'restricted' | 'transient' | 'app' | 'unknown'`。
   - `app`：本应用自己产生的报错（轮数上限、已停止、未连接、工具未执行等），一律不算额度。最好由调用方带 `source: 'app'`，而不是靠文字猜。
   - `quota`：明确的额度/用量/余额/周额度/out of credits。
   - `rate-limit`：429、too many requests、请稍后再试、频繁。
   - `auth`：登录过期、未登录、401、session expired、请重新登录。
   - `restricted`：账号受限、地区不可用、封禁、403 风控页。
   - `transient`：超时、网络错误、5xx、页面加载失败。
2. `isQuotaError` 保留为 `classifyFailure(...) === 'quota' || === 'rate-limit'` 的薄包装，避免一次改太多调用方；或直接替换调用方。
3. `RouteReason` 增加 `'auth' | 'restricted' | 'rate-limit'`（或在 step 上加 `failure` 字段），`routeLineText` / `routeWhy` 给出对应短句：「登录过期」「账号受限」「被限流」「报错」。
4. `nextSeat` 兜底：只在 `best.score >= 1`（或有命中词）时选成员；否则返回 undefined，群里提示「总控和备用都没答上，没有匹配的成员，请 @ 一位成员」。
5. 失败成员上给一个可点的处理建议：auth → 打开该账号重新登录；rate-limit → 稍后重试。不要自动切到同平台的其他账号。

## 测试
- `failureKind.test.ts`：每类至少 3 条中英文样例；「已达 8 轮上限，待回复」必须是 app 而不是 quota；「消息长度超出上限」不是 quota。
- `rooms.test.ts` 补：总控、备用都报错且无人得分时，nextSeat 返回 undefined。

## 验收
- 真机：让一个成员登录过期，群里应显示「登录过期」而不是「额度不足」。
- 轮数上限提示不再触发「额度不足」改派。

## 不做
- 不做多账号按额度轮换、限流自动切号（叠号）。
