> 基线：goxf/portable `ce363a3`（2026-12-06）。来源：参考项目 BytePioneer-AI/codex-host（LGPL-3.0，v0.36.0，2026-12-06 分析，服务器 ref show codex-host），只借思路、不搬代码。
> 接手的 AI 照仓库 AGENTS.md 做：门槛 `npm run typecheck`、`npx vitest run`、`npx electron-vite build`；界面改动加 `npm run design:check`，并先出效果图（skills/ui-mock），用户说「开工」才写。

# 接力交接打包：头 + 尾，长稿走附件

## 问题
接力工作流把上一棒的回复只截前 600 字（`roomWorkflow.ts` `RELAY_EXCERPT`，`relayStart`/`relayPrompt`）。结论、交付物清单通常在回复结尾，被截掉了。

## 改法（不涉及界面）
1. 新函数 `relayMaterial(text, platform)`，照评审 `reviewMaterial` 的做法：
   - ≤ 1500 字：全文内联。
   - 更长且成员平台能收 .md 附件：全文打成 `relay-hop-N.md` 附件，内联「开头 300 字 + 结尾 600 字 + 中间省略 X 字，全文见附件」。
   - 更长且收不了附件：内联「开头 300 字 + …中间省略 X 字… + 结尾 900 字」（CodexHost 的非对称截断：需求留开头，回复留结尾）。
2. `relayPrompt` 的说明句跟着改；气泡下的 `relayNote` 改成「@A 回复 N 字：已作附件 / 只收到开头和结尾」。
3. `roomWorkflowRun.ts` 把附件随这一棒发出（复用 `sendableAttachments`）。

## 不做
默认调度（非接力）的上下文窗口不动；群文件（成员产出的图片/文件）见 feat-rooms-member-files。

## 验收
- 单测：1500 字以内原样；3000 字 + 收附件平台 → 1 个附件 + 头尾；3000 字 + 不收附件 → 头 300 + 尾 900 且含省略说明；emoji/中文按字符切。
- 真机：接力群里让第一棒写 2000 字、结尾写「交付清单」，第二棒能引用到交付清单。
