# 假平台验收（goxf-fixture）

在云电脑上不登录任何真账号，验证群聊的轮转、交接、[FINAL] 收尾、没回复后「再发一次」。

    npm run fixture -- all            # 先 build，再跑 scripts/fixture/*.json
    npm run fixture -- relay --no-build --out work/fixture

- Linux 无显示器：先起 `Xvfb :99 &`，再 `DISPLAY=:99 npm run fixture -- all`。缺 libgtk-3 时 `sudo apt-get install -y libgtk-3-0 libnss3 libgbm1 libasound2`。
- 每次用临时 `--user-data-dir`，跑完删掉；不读写任何 BotArk 数据目录。
- 假平台只在 `?e2e=1`（或 localStorage `BOTHUB_E2E=1`）且有 `BOTARK_FAKE_SCRIPT` 时注册，正常使用不会出现（`src/adapters/fake/FakeAdapter.ts`）。
- 剧本：`bots`（名字、账号）、`script.accounts[].steps`（`text` 回复；`kind: silent | abort | error`；`delayMs`）、`rounds`（`say` 发消息或 `retry` 再发一次，`expect` 见 `scripts/fixture/check.mjs`）。
- 每步输出 `<剧本>-<步>.png` 和 `.json`（消息、错误条、平台收到的原文）。退出码 0 = 全过。
- 剧本 route-by-description 需要「谁来答」（PR #48）。
- 管不到的：真平台登录、网页结构变化、代理实网、Windows 自更新，这些仍要真机。
