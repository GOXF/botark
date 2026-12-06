> 基线：goxf/portable `f22dc26`（2026-12-06）。来源：2026-12-06 17:06 功能对比表。

# 手机端补功能 · 第三批（需要电脑端同步更多数据）

## 范围（2 项，电脑端和安卓都要改）
1. 切换历史会话：快照或新接口同步每个 Bot 的会话列表（标题、时间），手机可切换、可按需拉取历史。
2. 选项按钮和互动卡片：同步消息上的选项（widgets），手机显示并可点，点击结果回传电脑执行。

## 风险
- 快照变大：会话列表分页或按需拉取，旧客户端按能力标记隐藏。

## 步骤
第二批之后出效果图 → 用户说「开工」→ 写代码 → 门槛。

## 定稿（用户 2026-12-06 22:47 北京「开工」）
手机切会话电脑不跟（电脑只显示「手机在看」+ 一行提示）；安卓顶栏会话标题 ▾ + 时钟钮开历史弹层；安卓整行选项按钮、电脑胶囊加「在手机上选的 · HH:MM」；确认卡手机可答、答后两端一行结果写来源，进度卡手机只读；两端先到先得，服务端幂等。

## 协议（能力标记 sessions-widgets，旧端不带新字段）
- GET /api/mobile/v1/bots/:id/sessions?offset&limit&q → sessions/total/nextOffset/activeSessionId（电脑缓存 60 秒，分页稳定）
- GET /api/mobile/v1/bots/:id/sessions/:sid/messages?before&limit → messages/start/total（start>0 还有更早）
- POST /api/mobile/v1/bots/:id/viewing {sessionId|空} → 电脑状态 phoneViewing
- POST /api/mobile/v1/bots/:id/messages/:mid/options/:wid {text,index} → {already, record}
- POST /api/mobile/v1/approvals/:acc/:id 改为先到先得：第二次返回 {already:true, record}，不再执行
- 快照新增 messages[].options/cards、interactions、caps；WS 新帧 interaction（只发给有能力标记的端）

## 进度与交接
- 负责：Hark（见 PR #94 正文）
