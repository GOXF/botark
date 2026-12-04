> 基线：goxf/portable `737c6ea`（2026-12-04）。来源：Hark 协作群聊体检（2026-12-04 说明书第 12 节）。
> 这是方案稿，代码还没写。接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动先出效果图（skills/ui-mock），用户说「开工」再写代码。Muse 相关真机测试由用户自己做。

# 谁来答准确度

## 问题
1. `roomCoordinator.ts:74` `MANY` 正则含「你们、一起、协作、配合」，在打分之前检查。「你们谁会写 SQL」「一起看看这个报错」本来能选中一个人，却被交给总控（reason multi）。总控成为热点，额度最先耗尽。
2. `roomRouting.ts:27-28` `MIN_SCORE 2`、`MIN_LEAD 2`，且要求有命中词。没写简介/技能的成员几乎永远选不上，只能靠 @。
3. 上次回答者 +1（LAST_SPEAKER_SCORE）在门槛这么严的情况下作用有限。

## 改法
1. MANY 拆两档：强多人词（大家、各位、所有人、每个人、分别、分工、everyone、each of you）照旧交总控；弱词（你们、一起、协作、配合）只在打分没选出人时才算 multi。
2. 门槛：`MIN_LEAD` 改为 1，或在 best 有名字命中（NAME_SCORE）时免领先要求。保留 `MIN_SCORE 2`。数值以 docs/fixture.md 的假平台用例回归为准。
3. 简介为空的成员：在群设置里提示「写一句简介能被自动选中」；不要偷偷用平台名当关键词。
4. 「谁来答」那行文字里显示命中词（已有），没选中时显示「没人匹配，交总控」。

## 测试
- 扩充 rooms.test.ts / roomRouting 用例：「你们谁会写 SQL」→ 会 SQL 的成员；「大家分别说一下」→ 总控；原 9/9 假平台用例不回退。

## 验收
- 真机：设总控 + 备用，发「你们谁懂 X」「大家各说一句」「@某人」，看分派与预期一致；观察一天总控被调用的次数是否下降。
