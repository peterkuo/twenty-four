# 專案交接 (`twenty-four`)

> 最後更新：2026-12-26
> 當前版號：`v002`（依 `docs/REVIEW.md` 完成 Top 3 與關鍵 Bug 修繕，全品質閘門與 E2E 驗收通過）

## 目標與使用情境
- 撲克牌類家族第 36 款壓軸作品「二十四點 (24 Point Card Game)」：經典 4 張撲克牌數學益智解謎，採用零浮點誤差精確有理數（`num / den`＋GCD 約分）引擎。
- 支援全裝置（手機 `390×844` 2×2 超大牌面＋醒目 `+ − × ÷` 按鈕＋底部 3 輕分頁 `0px` 溢出；桌機 `1280×800` 單頁雙欄）。

## 使用者已確認的偏好、專案例外及原因
- **益智紙牌專案例外**（沿用 `solitaire` / `freecell` / `spider-solitaire` / `pyramid-solitaire` 核准範式，已記錄於 `AGENTS.md` 與 `docs/KNOWLEDGE.md`）：
  - 免除多人 AI 補位、同機防偷窺遮罩與 Mental Poker SRA 加密。
  - 改以「精確有理數全解求解器＋Lv.1–6 題目難度分級＋每日 10 題連闖與編號題 QR 分享競速＋單人／人機限時搶答對決（AI Lv.1–6）」落實完整互動與競技核心。
- **純休閒免費、零賭博邊界**：僅虛擬本機戰績（殿堂名題練習 `state.puzzleId` 不計入一般戰績）。
- **統一用語**：`↶ 悔棋 │ ↷ 前進`（禁用「重做」）；「◎ 評估」採兩段式漸進提示不劇透。
- **R042 ＋全站意見許願箱**：頂列純文字 `v001 by TaiOne`；「？」說明底部保留 `查看 TaiOne 的其他應用程式 ↗` 與低調 `回報問題／建議／敲碗` 連結（`offline.html` 保留並列入精確前綴白名單）。

## 檔案分工、資料保存、版本與快取機制
- `twenty-four-core.js`：純規則與精確有理數核心（`gcd`/`frac`/`fAdd`/`fSub`/`fMul`/`fDiv`）、規範去重全解求解器 `solve24`、安全遞迴下降表達式解析器（零 `eval`）、變體編解碼（`r=10.24.0`）、`1–10` 全部 10 組純分數題庫與 `1–13` 全部 6 組純分數神題、10 題殿堂級傳奇名題、每日 10 題序列、`GAME24-RECORD v1`（FNV-1a 校驗）。
- `twenty-four-ai.js`：Lv.1–Lv.6 人機搶答思維耗時／分數題掌握率校準模型與漸進提示建構器。
- `poker-cards.js` / `qr.js`：沿用共用純 SVG 大角標四色撲克牌與離線 QR 產生器。
- `app.js`：UI 控制器（兩步直覺合成互動、鍵盤 `1–4` / `+ - * /` / `Z` / `Y` / `N` 快捷鍵、自由算式輸入、安全儲存包裝 `twenty-four:prefs:v1` / `stats:v1` / `state:v1`）。
- `locales.js`：18 語系（含 `feedbackLink`；中文偵測先判 `-hant`/`-hans` 再判地區；`zh-TW`/`zh-CN` `fixedVersion` 含 `HTML`）。
- `site.js` / `download.js` / `versions.js` / `sw.js`：瀏覽器與主畫面安裝版快取隔離、GoatCounter（`/twenty-four/`）、`Ctrl+S`/`⌘S` 離線下載、歷史版本隨選讀取。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產出零外部依賴 `offline.html`（含完整 MIT `LICENSE`、`version.js`、R042 與 `feedbackLink` 精確白名單）。
- 圖示 `icons/app-{180,192,512}.png` 由 `tools/gen-icons.mjs` 原創生成（四花色撲克牌環繞金色 `24` 徽章）。
- 授權：MIT License © 2026 TaiOne。

## 本次更新的通用偏好與範本同步狀態
- 完整對齊最新 `webapp-kit` 規範（含全站統一意見許願箱、R042、`stability-lint` `0/0` 與 `stability-smoke` `5/5`）。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- Local `webApps.html`：待冷卻期統一補發布流程登記／刷新。
- GitHub 公開 `webApps` 目錄：尚未建立遠端儲存庫與發布，待補建倉後同步。

## 本機預覽、測試、建置及發布指令
```powershell
cd C:\projects\webApp\twenty-four
node tools/gen-icons.mjs
node tools/offline.mjs
node tools/preview.mjs 4173
node --test tools/verify.mjs
node ..\webapp-kit\tools\stability-lint.mjs twenty-four
node ..\webapp-kit\tools\stability-smoke.mjs twenty-four --no-slot
node tools/test-differential.mjs
node tools/test-properties.mjs
node tools/calibrate-levels.mjs
node tools/test-mutation.mjs
node tools/test-record-share.mjs
node tools/test-e2e-edge.mjs
```

### 一鍵補發布指令（待 GitHub 建倉冷卻期結束後由總控窗口執行）
```powershell
cd C:\projects\webApp\twenty-four
gh repo create peterkuo/twenty-four --public --source=. --remote=origin --push
gh api -X POST repos/peterkuo/twenty-four/pages -f "source[branch]=main" -f "source[path]=/"
gh repo edit peterkuo/twenty-four --description "Exact rational 24 Point Card Game — two-step card merge, expression validator, Lv.1–6 grading & VS AI race, daily 10-deal QR race, 10 classic puzzles, 18 languages, offline HTML." --homepage "https://peterkuo.github.io/twenty-four/"
# 等待 Pages 部署完成後，從 C:\projects\webApp 執行公開目錄同步：
cd C:\projects\webApp
node .\webapp-kit\tools\publish-app.mjs twenty-four --sync --queue
# 並補登 Local 測試清單：
cd C:\projects\webApp\webapp-kit
node tools/catalog.mjs --add twenty-four "二十四點"
node tools/catalog.mjs --refresh
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 預期儲存庫：`https://github.com/peterkuo/twenty-four`（**尚未建立**）
- 本機分支：`main`（已完成初始提交，工作區乾淨）
- 預期 Pages 來源：`main` 根目錄
- 預期正式網址：`https://peterkuo.github.io/twenty-four/`

## 如何查核線上版本與本機待發布內容
- 尚未推送至 GitHub；本機待發布版本為 `v001`。

## 統計、搜尋驗證及索引狀態
- GoatCounter 端點已內建（`https://taione.goatcounter.com/count`，固定路徑 `/twenty-four/`，模擬驗證通過；待上線實測）。
- Search Console 與主站 Sitemap：待首次上線並同步 `webApps` 後觸發。

## 已測項目與結果、實機待測項目
- **已測全過（詳見 `AUDIT_REPORT.md`）**：
  - Gate 1 差分（`2,954` 次獨立 BigInt 有理數比對 100% 吻合）
  - Gate 2 不變量／安全解析／零浮點誤差（`45` 項全過）
  - Gate 3 Lv.1–6 校準（`40.0% → 99.0%`、`30.48s → 4.66s`、求解器 100% 正確、P95 `0.60ms`）
  - Gate 4 定向突變（`12/12 KILLED`）
  - Gate 5 紀錄／校驗／每日 10 題／QR `<svg>`
  - Gate 6a `verify.mjs`（`16/16`）、6b `stability-lint`（`0/0`）、6c `stability-smoke`（`5/5`）、6d Edge CDP 雙視窗 E2E（桌機／手機 `0px` 溢出、兩步合併與表達式過關、漸進評估、QR `178×178px`、VS AI／無解／`#ioDialog`／每日／`de`/`ar`／`offline.html` 全過、`0` error）
- **待實機與線上驗證**：iPhone/iPad Safari 與 Android Chrome 實體觸控／鍵盤／加入主畫面／安全區、線上 Pages 部署、GoatCounter 實送、公開目錄同步與手機掃正式 QR。

## 已知限制與下一步
- 無阻礙項；冷卻期解除後執行上方一鍵補發布指令即可上線並同步 `webApps`。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/twenty-four](https://github.com/peterkuo/twenty-four)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/twenty-four/](https://peterkuo.github.io/twenty-four/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `c0ae9aacb29e067ab1dc9f0fb97e19b3eb6d118e`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## 七點式靜態審查與 1,000 局無頭壓測紀錄（2026-12-26）
- **修復 Bug 數**：6 項（最小局部 Diff，涵蓋 `twenty-four-core.js` 與 `app.js`，並重建 `offline.html`）
  1. `twenty-four-core.js` `frac()`：移除 `n | 0` 回退，嚴格拒絕 `NaN`/`Infinity`/非安全整數／非數值並回傳 `null`（防 `NaN`/`Infinity` 穿透為 `0`）。
  2. `twenty-four-core.js` `cardCode()`：補 `!Number.isInteger(id)` 防 `NaN`/浮點繞過 `0..51` 範圍檢查回傳 `'Cundefined'`。
  3. `twenty-four-core.js` `normalizeRules()`：排除 `boolean`/`null`/`''` 穿透 `Number(true) === 1` 目標值檢查。
  4. `twenty-four-core.js` `importRecord()`：匯入 `claimed_unsolvable_ok`/`claimed_unsolvable_wrong` 補呼叫 `pushSnapshot(st)` 對齊 `history` 狀態；補保留 `ai_won` 狀態與 `finalExpr`（並於 `app.js` `renderResultOverlay()` 以 `elapsedMs` 作 `aiPlan` 缺省秒數回退）。
  5. `app.js` `syncTimerToStatus()` & `updateAiProgress(allowFinish)`：統一於 `handleUndo`/`handleForward`/`handleCardClick`/`renderMoveLog` 跳步同步啟停計時器；`renderTable()` 改傳 `allowFinish = false` 消除渲染期改寫 `state.status` 與遞迴重呼 `renderAll()`。
  6. `app.js` `cleanup()` & `recordRoundOutcome()`：補集中式 `cleanup()`（`pagehide` 清除 `timerHandle` 與 `toastTimer`）；以 `wasDailyDone` 防重玩每日第 10 題重複累加 `stats.dailyCompleted`。
- **新增工具**：`tools/state-test.mjs`（介接 `../../webapp-kit/tools/shared-invariants.mjs`，涵蓋 10% 重複 `reqId`、10% 舊 `seq`、5% `controllerEpoch` 重連切換與紀錄匯出匯入、每 5 步 JSON 往返與資訊隔離、`slots.length + steps.length === 4` 守恆、`deriveUIState` 非突變與每 100 局記憶體檢查）。
- **驗證結果**：
  - `node tools/state-test.mjs`：`PASS: [twenty-four] 1000 games, 0 errors`
  - `node tools/offline.mjs`：重建成功
  - `node --test tools/verify.mjs`：`16/16` 通過
  - `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs C:\projects\webApp\twenty-four`：`0 error(s), 0 warn(s)`
  - 既有品質閘門回歸：`test-properties`（`45` OK）、`test-record-share`（OK）、`test-differential`（`2954` 100% match）、`test-mutation`（`12/12 KILLED`）
- **KNOWN_BUGS_CANDIDATE**：無（本次修復全屬既有 `KNOWN_BUGS.md` #6/#7/#10/#17/#20 範疇）

## v002 產品評審修繕紀錄（2026-12-26）
- **依據**：`docs/REVIEW.md`（原評分 79）Top 3 與關鍵 Bug 完整修繕，版號升至 `v002` 並重建 `offline.html`。
- **主要變更**：
  1. **接回進度持久化與防誤洗（Top 1）**：`boot()` 無 Hash 時讀取 `STATE_KEY` 恢復上次牌局、每日 10 題 `dailyIndex` / `dailyResults` 或名題；頂列 `#levelSelect` 依模式明確顯示「難度 Lv.X」或「AI Lv.X」，且於每日挑戰、名題或已走步數的進行中牌局切換等級時不再無預警洗局（改為 Toast 提示下一局套用）；`replayCurrentDeal()` 標記重玩局避免重複灌水 `Solved` / `Streak`；`resetStatsBtn` 加入兩段式確認防誤清空（R099）。
  2. **首屏 80/20 大掃除（Top 2）**：桌機端（`≥ 960px`）隱藏 `.table-bottom-bar` 消除重複工具列；行動端（`≤ 959px`）預設收折 `#exprForm` 並以 `#exprToggleBtn` 切換、補上 `#tableRedoBtn`（`↷ 前進`）且行動按鈕全面對齊 `≥ 44px` 熱區（R100）；牌桌頂部新增首屏膠囊列（`隨機 ｜ 每日 ｜ 傳奇名題`）並活化 `#dailySkipBtn` 每日跳過鍵；收斂 `.hint-glow` 與 AI 進度條至無印低彩度色票，移除 `? Help` 內重複的外觀設定。
  3. **擴充 Lv.5/6 題庫、分享戰書與操作修正（Top 3）**：`twenty-four-core.js` 的 `generateDeal()` 改採 40% 經典分數池＋60% 稀缺 1–2 解高難題混抽，打破 6–10 題循環；`handleOpClick()` 未選牌時改以 Top-Layer Toast 提示不偷選第 1 張牌；過關分享（`openShareDialog`）自動帶入不劇透算式的耗時／題號戰書文案；同步補齊 `locales.js` 18 語系鍵值。
- **驗證結果**：`node tools/offline.mjs` 重建通過；`verify.mjs`（16/16）、`test-properties`（45 OK）、`test-record-share`（OK）、`test-differential`（2954 100%）、`test-mutation`（12/12 KILLED）、`calibrate-levels`（OK）、`state-test`（1000 games, 0 errors）、`stability-lint`（0/0）、`test-e2e-edge`（desktop/mobile 0px overflow, errors=0）、`stability-smoke`（5/5）全數通過。

## POKER-GAME-SPEC 版面與互動規範對齊（2026-12-27，沿用 `v002`）
- **對齊項目**：
  1. **桌機 `>= 960px` 左側 100% 全滿屏大牌桌**：採 `tripeaks-solitaire` 黃金範本（CSS Grid ＋ `.workspace { display: contents }`，零重複 DOM id），將 `.topbar` 收進右側欄（`308px–344px`）最上方，左側牌桌從頂到底 100% 滿屏；桌機牌面依可用寬高自適應放大（`1280×800` 下 `cardW=192px`，`op-btn` / `expr-form` 同步放寬），`de` / `ar` 雙視窗皆 `0px` 溢出。
  2. **多人方位標示**：本作為單人益智紙牌（無座位方位），依規範略過。
  3. **指標隔離與座標 Hit-Test**：無重疊疊牌／空槽；仍為 `.inter-card` 補 `pointer-events: none`，並於 `tools/test-e2e-edge.mjs` 納入桌機與手機 `document.elementFromPoint` 上／下半部命中驗證。
  4. **消除偽按鈕與結算彈窗 `×` 關閉鍵**：將評估面板右上角 `#evalStatusTag` 由 `<span>` 改為真正可點擊切換的 `<button>`（同步 `aria-pressed`、文字、樣式與手機 `>= 44px` 觸控高度）；`#roundResult` 新增 `#resultCloseBtn`（`×`）並以 `resultDismissed` 維持關閉狀態（切換評估不彈回；`Escape` 亦可關閉；動作／跳步自動重設）。
- **驗證結果**：`node tools/offline.mjs` 重建成功；`verify.mjs`（16/16）、`stability-lint`（0 error / 0 warn）、`test-e2e-edge.mjs`（桌機 `1280×800` `0px` 溢出、`tableTop=true`、`fullH=true`、`sidebar=344px`、`cardW=192px`；手機 `390×844` `0px` 溢出、`opH=50px`、`evalPillH=44px`、`hit-test=OK`、`resultClose+evalToggleBtn=OK`、`errors=0`）全數通過。

## Wave 2 撲克規範收官對齊（`v004`｜2026-12-27）
- **註記**：`twenty-four` 屬純單人／人機限時益智紙牌（無 P2P 連線模組），不硬塞連線大廳。
- **對齊項目**：`R163` 綠絨桌校準護眼配色（6 色票＋自訂 `<input type="color">`＋深色 token 化＋`localStorage` 持久化）、桌機可拖拉側欄（`#paneResizer` `300px–50%/640px`＋`@container sidepane` 縮放）、`R100` 語系移至 `#helpDialog`、`R095`/`R105`/`R154`/`R168`（`#helpDialog` 置首＋移除 `querySelector('dialog[open]')`），重建 `offline.html`。
- **驗證結果**：`verify.mjs` 16/16、`test-differential`、`test-properties`、`test-record-share`、`test-e2e-edge`（含 R115 `setDownloadBehavior: deny`、R100/R163/R168 斷言）、`stability-lint` **0 error / 0 warn**、`stability-smoke` **8/8** 全數通過。
