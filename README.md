# 24 Point Card Game

Live site (pending initial GitHub Pages publish): `https://peterkuo.github.io/twenty-four/`
Public app directory: `https://peterkuo.github.io/webApps/`

A minimalist, zero-dependency **24 Game** playing-card math puzzle powered by exact reduced rational arithmetic (`num / den`), eliminating floating-point rounding traps such as `8 ÷ (3 − 8 ÷ 3) = 23.999999999999996`.

## Features

- **Exact Rational Fraction Engine**: Every `+ − × ÷` step uses reduced integer numerator/denominator arithmetic — zero floating-point drift, zero `-0`.
- **Two-Step Card Merging + Expression Validator**: Tap card 1 → tap `+ − × ÷` → tap card 2 to merge into a labeled intermediate tile, use keyboard shortcuts (`1–4`, `+ - * /`, `Z`, `Y`), or type a full expression (e.g. `8 / (3 - 8 / 3)`) verified by a safe recursive-descent parser.
- **Unlimited Undo & Forward**: Step backward (`↶ Undo`) and forward (`↷ Forward`) freely without losing progress.
- **Exact All-Solutions Solver & Progressive `◎ Eval`**: Canonical deduplication finds every genuinely distinct solution, grades each deal **Lv.1–Lv.6**, and reveals hints progressively (count & fraction status → Step 1 → all solutions).
- **VS AI Timed Race (Lv.1–Lv.6)**: Race calibrated AI opponents simulating human think times and fraction-trap mastery.
- **Variants (`☰ Mode`)**: Card values `1–10` (default 40-card deck), `1–13` (full 52 cards), or `J/Q/K = 1` (kids mode); target presets `10 / 24 / 36` or custom `1–99`; optional **No Solution** challenge mode.
- **Daily 10-Deal Challenge, QR Race & 10 Classic Puzzles**: Share exact deals, rules, or `GAME24-RECORD v1` text records with QR codes.
- **Offline HTML & 18 Languages**: Press `Ctrl+S` / `⌘S` (or use Help → Download offline HTML) to save a standalone single-file copy that works via `file://` with zero network requests.

## Platforms & Install

- **iPhone / iPad (Safari)**: Tap **Share** → **Add to Home Screen** → **Add**.
- **Android (Chrome)**: Open **⋮** → **Install** or **Add to Home screen**.
- **Desktop**: Works directly in modern Chromium, Safari, and Firefox; supports dual-pane layout and keyboard shortcuts.

## Privacy & License

- 100% free casual math puzzle — no accounts, no ads, no real-money mechanics. Stats and preferences stay in your browser storage.
- Public GitHub Pages visits only send an anonymous pageview count to GoatCounter (`/twenty-four/`); local previews, `file://`, and offline HTML never send requests.
- Licensed under the [MIT License](LICENSE). I write under the pen name **TaiOne**, which sounds like Taiwan.

## Local Development & Quality Gates

```sh
node tools/gen-icons.mjs
node tools/offline.mjs
node tools/preview.mjs 4173
node --test tools/verify.mjs
node tools/test-differential.mjs
node tools/test-properties.mjs
node tools/calibrate-levels.mjs
node tools/test-mutation.mjs
node tools/test-record-share.mjs
node tools/test-e2e-edge.mjs
```
