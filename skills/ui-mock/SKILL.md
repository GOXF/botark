---
name: ui-mock
description: 任何界面改动开工前出效果图时用（用户说「开工」前只出图不写代码）
---
1. 读 docs/goxf-design.md：字号、圆角、颜色只用档位和 token，组件优先用 components/ui。
2. 用真组件截图：`node scripts/goxf-mock.mjs <名字>`（在 mock 注册表里加一项，假数据、假 bridge），不要手画。
3. 浅色和深色各截一张，按 docs/goxf-design.md 文末清单自查后再发给用户。
4. 被否决的方案留在 mock 注册表里，不删。
5. 用户说「开工」才写代码；写完再用 mock 或 playwright 实测一遍。
