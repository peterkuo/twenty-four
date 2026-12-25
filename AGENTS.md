# 24 Point Card Game (`twenty-four`) 專案規範

本專案遵循 `C:\projects\AGENTS.md`、`C:\projects\webApp\AGENTS.md`、`C:\projects\webApp\webapp-kit\AGENTS.md` 與 `C:\projects\webApp\webapp-kit\docs\POKER-GAME-SPEC.md`。

## 專案例外（益智紙牌核准範式）

比照 `solitaire` / `freecell` / `spider-solitaire` / `pyramid-solitaire` 已核准之單人益智紙牌例外：

- 二十四點本質為全明牌 4 張數學益智解謎（無隱藏手牌），免除「多人 AI 補位、同機傳玩防偷窺遮罩與 Mental Poker SRA 加密」。
- 改以「**精確有理數全解求解器＋Lv.1–6 題目難度分級＋每日挑戰（10 題連闖）與編號題 QR 分享競速＋單人／人機限時搶答對決（AI Lv.1–6 模擬真實人類思維耗時與解題率）**」落實完整互動與競技核心。

## 常用指令

- 重建離線單檔：`node tools/offline.mjs`
- 本機預覽準備：`node tools/prepare-preview.mjs`
- 啟動預覽伺服器：`node tools/preview.mjs 4173`
- 6 道品質驗收：
  - Gate 1 差分驗證：`node tools/test-differential.mjs`
  - Gate 2 不變量與無浮點誤差：`node tools/test-properties.mjs`
  - Gate 3 分級校準：`node tools/calibrate-levels.mjs`
  - Gate 4 定向突變：`node tools/test-mutation.mjs`
  - Gate 5 每日／編號／牌譜／分享：`node tools/test-record-share.mjs`
  - Gate 6 靜態與實機驗證：`node --test tools/verify.mjs`、`node ../webapp-kit/tools/stability-lint.mjs twenty-four`、`node ../webapp-kit/tools/stability-smoke.mjs twenty-four --no-slot`、`node tools/test-e2e-edge.mjs`
- 發布（冷卻解除並建倉後）：`node tools/publish.mjs`
