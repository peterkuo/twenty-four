# 品質驗收報告 — 二十四點 (`twenty-four` `v001`)

> 驗收日期：2026-12-25
> 範圍：撲克牌類家族第 36 款壓軸作品 `twenty-four` `v001`（單人／人機競速益智數學紙牌；本機完成全部 6 道品質驗收與 Git 初始提交，依冷卻策略暫緩 `gh repo create`）。

## 驗收總覽（6 道品質閘門全數通過）

| 閘門 | 指令 | 結果 | 關鍵量化數據 |
| --- | --- | --- | --- |
| **Gate 1：獨立 Reference Model 差分測試** | `node tools/test-differential.mjs` | **PASS** | `2,954` 次獨立 BigInt 有理數交叉比對（窮舉全部 `715` 組 `1–10` 多重集＋`540` 組 `1–13`/多目標題＋經典／分數池）**100% 吻合**，且每條輸出算式皆通過獨立遞迴下降解析器反驗 |
| **Gate 2：Property-Based 不變量與安全測試** | `node tools/test-properties.mjs` | **PASS** | `45` 項檢查全過：`8÷(3−8÷3) = 24/1` 零浮點誤差、零 `-0`、10 大殿堂名題無重複牌／無重複多重集、Undo/Forward 嚴格對稱、表達式解析器防注入與除零、無解宣告判定正確 |
| **Gate 3：Lv.1–Lv.6 分級校準** | `node tools/calibrate-levels.mjs` | **PASS** | `n=400` 混合基準池、求解器 **100% 正確**、無快取 P95 = **`0.60ms`**、L1→L6 解題率嚴格單調遞增且平均耗時嚴格單調遞減（見下表） |
| **Gate 4：定向 Mutation Testing** | `node tools/test-mutation.mjs` | **PASS** | **`12/12 KILLED (100%)`**（涵蓋 GCD 約分、除零、減法、反向減法、分數判定、牌面多重集驗證、自我合併、目標比較、悔步指標、FNV-1a 校驗碼、J/Q/K=1、AI Lv.6 校準） |
| **Gate 5：紀錄序列化、分享連結、每日與 QR** | `node tools/test-record-share.mjs` | **PASS** | 24 組規則編解碼往返、`GAME24-RECORD v1` 匯出／貼上還原與竄改校驗攔截、中途進度還原、每日 10 題連闖決定性與零重複、純 JS 離線 QR `<svg>` 生成 |
| **Gate 6a：靜態規則與 18 語系／離線／R042** | `node --test tools/verify.mjs` | **PASS** | **`16/16` 全過**（18 語系齊備、零重複 id、無 `重做`/`讓子`/`location.reload`/CDN、離線單檔一致、R042 與意見許願箱精確白名單、GoatCounter 隔離、preview 白名單、JS 語法） |
| **Gate 6b：跨專案靜態地雷快篩** | `node ../webapp-kit/tools/stability-lint.mjs twenty-four` | **PASS** | **`0 error(s), 0 warn(s)`** |
| **Gate 6c：通用 5 關混沌煙霧測試** | `node ../webapp-kit/tools/stability-smoke.mjs twenty-four --no-slot` | **PASS** | **`5/5 gates`** |
| **Gate 6d：實機無頭 Edge CDP 雙視窗 E2E** | `node tools/test-e2e-edge.mjs` | **PASS** | 桌機 `1280×800` `0px` 溢出雙欄、手機 `390×844` `0px` 溢出（2×2 大牌面＋運算子高 `52px`＋3 輕分頁）、`3,3,8,8` 兩步合併通關＋不污染戰績、`1,3,4,6` 表達式驗證過關、`◎ 評估` 兩段式不劇透提示、QR `<svg>` 實測 `178×178px`、VS AI／無解／`#ioDialog`／每日深連結／`de`/`ar` RTL／`file://` `offline.html` 全過，**`0` Console/Runtime Error** |

## Gate 3 校準明細（`n=400` 混合池，無快取 P95 = `0.60ms`）

| 等級 | 總解題率 | 分數陷阱題掌握率 | 平均思維耗時 |
| --- | ---: | ---: | ---: |
| **Lv.1 入門** | 40.0% | 2.4% | 30.48s |
| **Lv.2 初階** | 50.2% | 11.4% | 27.08s |
| **Lv.3 進階** | 68.5% | 34.1% | 21.38s |
| **Lv.4 熟練** | 81.0% | 61.0% | 15.90s |
| **Lv.5 專家** | 93.5% | 83.7% | 9.62s |
| **Lv.6 大師** | 99.0% | 100.0% | 4.66s |

## 驗收期間抓到並修復的真實缺陷

1. **規範去重求值順序誤判（Gate 1 差分抓出）**：`[1,3,7,9]` 之 `(1 + 7) × 9 ÷ 3` 可用純整數順序 `(9 ÷ 3) × (1 + 7)` 計算，原 DFS 先記錄含分數順序 `((1 + 7) ÷ 3) × 9` 後略過了後續純整數路徑；已修正為同規範鍵下優先保留純整數與較淺括號深度之求值路徑，並以窮舉確認 `1–10` 真正的純分數必須題恰好 10 組、`1–13` 含 J/Q/K 純分數神題恰好 6 組。
2. **表達式內層除零後崩潰（Gate 2 抓出）**：`parseExpr` 原於檢查 `node.divZero || right.divZero` 之前呼叫 `fOp`，於 `8 / (3 - 3) + 8` 會取值異常；已調整檢查順序至 `fOp` 之前。
3. **剪貼簿降級防呆（Gate 6b 抓出）**：`copyText` 補上外層 `try/catch` 與 `.catch()` 雙重降級，達成 `0 error(s), 0 warn(s)`。

## 待實機與線上驗收項目

- iPhone / iPad Safari 與 Android Chrome 實機觸控、螢幕鍵盤遮擋、加入主畫面與頂端安全區檢查。
- 待 GitHub 建倉冷卻期解除後執行 `gh repo create`、Pages 部署確認、GoatCounter 實送、公開清單 `webApps` 同步與手機實掃正式 QR Code。
