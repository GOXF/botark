> 基线：goxf/portable `f22dc26`（2026-12-06，按此重写；原稿基线 `737c6ea`，当时 1490 行）。来源：Hark 协作群聊体检（2026-12-04 说明书第 12 节）。
> 这是方案稿，代码还没写。接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动先出效果图（skills/ui-mock），用户说「开工」再写代码。Muse 相关真机测试由用户自己做。

# 拆分 roomStore.ts

## 问题
`src/renderer/src/rooms/roomStore.ts` 现在 **1800 行**（12-04 时 1490 行；#75 暂停/继续、#80 交接打包、#81 静默回复、#82 代次合并后又涨了 310 行），远超仓库 400 行规则。之后的 rooms PR（#61、#68、#73、#77、#83、#84）都要改它，冲突概率大。建议**最先合**。

已经拆出去的（不用再动）：`failureKind.ts`、`quietReply.ts`、`relayGeneration.ts`、`relayMaterial.ts`、`roundCap.ts`、`roomRetry.ts`、`roomSeats.ts`、`roomFileBacking.ts`、`roomWorkflowRun.ts`、`transientReply.ts`、`unaskedStop.ts`。

## 改法（只搬代码，不改行为）
按 `f22dc26` 的行号：
- `roomPersist.ts`：存储后端、迁移、`flushRoomPersistence`、`clearRoomPersistence`、`roomStorage`（约 87–145 行）。
- `roomPause.ts`：`pauseRoom*`、`resumeRoom*`、`isRoomPaused`、`resumeNote`、`waitIfPaused`、`PAUSED_NOTE`（约 532–604 行）。
- `roomMembers.ts`：`reconcileRoomMemberList`、`initialMember`、`revokeCoordination`、`setRoomAdministrator`、`reconcileRooms`、`addRoom`、`removeMember`、`addMemberToRoom`、`moveMemberToRoom`、`setGroupAdministrator`（约 288–452、653–885 行）。
- `roomAsk.ts`：超时常量、`RoomTurnError`、`roomFailureNotice`、`watchLateReply`、`isHarkForbidden`、`continueWithLatePost`、`roomMediaSource`、`memberReply`（约 886–1237 行，最大的一块）。
- `roomMessages.ts`：`removeMessages`、`recallRoomMessage`、`resendRoomMessage`（约 1238–1279 行）。
- `roomSeatsRun.ts`（或并入现有 `roomSeats.ts`）：`storedCoordinatorPick`、`setRoomCoordinatorPick`、`addRoute`、`takeSeat`、`seatTakeover`、`workflowDeps`（约 1280–1416 行）。
- `roomStore.ts` 只留 zustand store、运行表（`runs`、`pendingTurns` 等）、`submitBrief` 和对外 action，目标 < 400 行；`submitBrief`（1417 行起，约 380 行）若仍超，再拆 `roomSubmit.ts`。
- 运行表 `runs` / `capQueues` / `activeAccounts` 放 `roomRuns.ts`，各模块从这里取，避免循环依赖。
- 对外导出保持不变（`roomStore.ts` 重新导出），调用方不改。

## 测试
- 三项门槛全过；`rooms.test.ts`（现 1139 行）及其他 rooms 测试不改断言即通过。

## 验收
- 纯重构，无界面变化，无需真机；合并后再变基其它 rooms PR。
