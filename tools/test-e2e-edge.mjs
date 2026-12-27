// Gate 6: Real Headless Microsoft Edge CDP Dual-Viewport E2E & Button Liveness Audit
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAllowedPreviewFile } from './preview.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
];
const BROWSER = EDGE_PATHS.find(p => existsSync(p));
if (!BROWSER) throw new Error('No Chromium/Edge binary found for E2E.');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'
};

function startStaticServer(rootDir) {
  const server = createServer(async (req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = p === '/' ? 'index.html' : p.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(join(rootDir, file));
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(data);
        return;
      } catch { /* fallthrough */ }
    }
    res.writeHead(404).end();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const rootDir = resolve('.');
const { server, url } = await startStaticServer(rootDir);
const userData = mkdtempSync(join(tmpdir(), 'tf-edge-'));
const debugPort = 9422 + Math.floor(Math.random() * 350);
const proc = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${userData}`,
  'about:blank'
], { stdio: 'ignore' });

const openClients = [];

async function getJSON(u) {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(u); if (r.ok) return r.json(); } catch { /* retry */ }
    await wait(150);
  }
  throw new Error('CDP endpoint timeout: ' + u);
}

async function openTab(targetUrl) {
  const res = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
  const info = await res.json();
  const c = new CDPClient(info.webSocketDebuggerUrl);
  openClients.push(c);
  await c.ready;
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  await c.send('Network.enable');
  try { await c.send('Browser.setDownloadBehavior', { behavior: 'deny' }); } catch { /* ignore */ }
  return { client: c, id: info.id };
}

try {
  await getJSON(`http://127.0.0.1:${debugPort}/json/version`);
  const errors = [];

  function watchErrors(client, label) {
    client.ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(`[${label}] exception: ${m.params?.exceptionDetails?.text}`);
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        errors.push(`[${label}] console.error: ${JSON.stringify(m.params.args)}`);
      }
    });
  }

  // ---- 1. Desktop 1280x800 dual-pane ----
  const desk = await openTab(url + '?lang=zh-TW');
  watchErrors(desk.client, 'desktop');
  await desk.client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await wait(700);

  const dInfo = await desk.client.eval(`(() => {
    const tableRect = document.querySelector('.table-felt').getBoundingClientRect();
    const topbarRect = document.querySelector('.topbar').getBoundingClientRect();
    const cards = [...document.querySelectorAll('#cardArena .math-card-btn')];
    const cardW = cards.length ? Math.round(cards[0].getBoundingClientRect().width) : 0;
    const hitOk = cards.every(btn => {
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const topHit = document.elementFromPoint(cx, r.top + r.height * 0.35);
      const botHit = document.elementFromPoint(cx, r.top + r.height * 0.78);
      return (topHit === btn || btn.contains(topHit)) && (botHit === btn || btn.contains(botHit));
    });
    return {
      lang: document.documentElement.lang,
      version: document.getElementById('version')?.textContent,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      hasSide: getComputedStyle(document.querySelector('.pane-side')).display !== 'none',
      mobileTabsHidden: getComputedStyle(document.querySelector('.mobile-tabs')).display === 'none',
      tableTopAligned: Math.abs(tableRect.top - topbarRect.top) <= 4 && tableRect.top <= 16,
      tableFullHeight: tableRect.bottom >= window.innerHeight - 16,
      topbarInSidebar: topbarRect.left >= tableRect.right - 2,
      sidebarW: Math.round(topbarRect.width),
      cardW,
      hitOk,
      cardBtns: cards.length,
      undoText: document.getElementById('undoBtn')?.textContent,
      fwdText: document.getElementById('redoBtn')?.textContent,
      moreAppsHref: document.getElementById('moreAppsLink')?.getAttribute('href'),
      feedbackHref: document.getElementById('feedbackLink')?.getAttribute('href'),
      evalTagName: document.getElementById('evalStatusTag')?.tagName,
      langInHeader: Boolean(document.querySelector('header #language')),
      langInHelp: Boolean(document.querySelector('#helpDialog #language')),
      helpFirstDialog: document.querySelector('dialog')?.id === 'helpDialog',
      swatchesCount: document.querySelectorAll('#helpShellSwatches .shell-swatch').length,
      rzOk: Boolean(document.getElementById('paneResizer')) && document.getElementById('paneResizer').getAttribute('role') === 'separator'
    };
  })()`);
  assert.equal(dInfo.langInHeader, false, 'R100: #language must not stay in header!');
  assert.equal(dInfo.langInHelp, true, 'R100: #language must live inside #helpDialog!');
  assert.equal(dInfo.helpFirstDialog, true, 'R168: #helpDialog must be first <dialog>!');
  assert.equal(dInfo.swatchesCount, 6, 'R163: 6 eye-care swatches required!');
  assert.equal(dInfo.rzOk, true, 'Desktop #paneResizer must exist with role=separator!');
  const darkTone = await desk.client.eval(`(() => {
    document.getElementById('helpDialog').showModal();
    document.querySelector('#helpShellSwatches [data-swatch="pineDark"]').click();
    const tone = document.documentElement.dataset.themeTone;
    document.querySelector('#helpShellSwatches [data-swatch="warm"]').click();
    document.getElementById('helpDialog').close();
    return tone;
  })()`);
  assert.equal(darkTone, 'dark', 'R163: pineDark must set data-theme-tone=dark!');
  assert.equal(dInfo.lang, 'zh-TW');
  assert.match(dInfo.version, /^v\d{3,} by TaiOne$/);
  assert.equal(dInfo.overflow, false, 'Desktop horizontal overflow!');
  assert.equal(dInfo.hasSide, true, 'Desktop dual-pane missing!');
  assert.equal(dInfo.mobileTabsHidden, true, 'Mobile tabs must be hidden on desktop!');
  assert.equal(dInfo.tableTopAligned, true, 'Desktop felt table must align flush with sidebar topbar top!');
  assert.equal(dInfo.tableFullHeight, true, 'Desktop felt table must stretch full viewport height!');
  assert.equal(dInfo.topbarInSidebar, true, 'Desktop topbar must be tucked into right sidebar!');
  assert.ok(dInfo.sidebarW >= 304 && dInfo.sidebarW <= 348, `Sidebar width out of range: ${dInfo.sidebarW}px`);
  assert.ok(dInfo.cardW >= 160, `Desktop card width too small: ${dInfo.cardW}px`);
  assert.equal(dInfo.hitOk, true, 'Desktop card hit-test obstructed!');
  assert.equal(dInfo.cardBtns, 4, 'Initial arena must render 4 cards');
  assert.equal(dInfo.evalTagName, 'BUTTON', '#evalStatusTag must be a real clickable <button>!');
  assert.match(dInfo.undoText, /悔棋/);
  assert.match(dInfo.fwdText, /前進/);
  assert.doesNotMatch(dInfo.fwdText, /重做/);
  assert.equal(dInfo.moreAppsHref, 'https://peterkuo.github.io/webApps/');
  assert.match(dInfo.feedbackHref, /^https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=twenty-four/);

  // Load classic pz01-3388 & solve via TWO-STEP CLICK MERGING (8 / 3 = 8/3, 3 - 8/3 = 1/3, 8 / 1/3 = 24!)
  await desk.client.eval(`window.TwentyFourApp.loadPuzzle('pz01-3388')`);
  await wait(160);
  // Click card 3 (8), '/', card 1 (3) -> 8/3
  await desk.client.eval(`
    document.querySelectorAll('#cardArena .math-card-btn')[2].click();
    document.getElementById('opDiv').click();
    document.querySelectorAll('#cardArena .math-card-btn')[0].click();
  `);
  await wait(120);
  const after1 = await desk.client.eval(`window.TwentyFourApp.getState().slots.map(s => s.val)`);
  assert.ok(after1.includes('8/3'), 'Exact fraction 8/3 must appear, got ' + after1);

  // Undo & Forward symmetry check
  await desk.client.eval(`document.getElementById('undoBtn').click()`);
  await wait(80);
  assert.equal(await desk.client.eval(`window.TwentyFourApp.getState().slots.length`), 4);
  await desk.client.eval(`document.getElementById('redoBtn').click()`);
  await wait(80);
  assert.equal(await desk.client.eval(`window.TwentyFourApp.getState().slots.length`), 3);

  // Merge 3 - 8/3 = 1/3
  await desk.client.eval(`(() => {
    const btns = [...document.querySelectorAll('#cardArena .math-card-btn')];
    const b3 = btns.find(b => b.getAttribute('aria-label') === '3');
    const b83 = btns.find(b => b.getAttribute('aria-label').startsWith('8/3'));
    b3.click();
    document.getElementById('opSub').click();
    b83.click();
  })()`);
  await wait(120);
  const after2 = await desk.client.eval(`window.TwentyFourApp.getState().slots.map(s => s.val)`);
  assert.ok(after2.includes('1/3'), 'Exact fraction 1/3 must appear, got ' + after2);

  // Merge 8 / 1/3 = 24 -> WON! (and verify practice puzzle does NOT pollute stats!)
  await desk.client.eval(`(() => {
    const btns = [...document.querySelectorAll('#cardArena .math-card-btn')];
    const b8 = btns.find(b => b.getAttribute('aria-label') === '8');
    const b13 = btns.find(b => b.getAttribute('aria-label').startsWith('1/3'));
    b8.click();
    document.getElementById('opDiv').click();
    b13.click();
  })()`);
  await wait(160);
  assert.equal(await desk.client.eval(`window.TwentyFourApp.getState().status`), 'won');
  assert.equal(await desk.client.eval(`!document.getElementById('roundResult').hidden`), true);
  assert.equal(await desk.client.eval(`window.TwentyFourApp.getStats().solved`), 0, 'Practice puzzle must NOT overwrite general stats!');

  // Result overlay × close button dismisses overlay and stays dismissed across eval re-renders
  await desk.client.eval(`document.getElementById('resultCloseBtn').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`document.getElementById('roundResult').hidden`), true, 'Result overlay × must dismiss overlay');

  // Progressive ◎ Eval check (spoiler-free count -> Hint Step 1 -> Show All Solutions)
  await desk.client.eval(`document.getElementById('evalToggleBtn').click()`);
  await wait(180);
  assert.equal(await desk.client.eval(`document.getElementById('roundResult').hidden`), true, 'Dismissed result overlay must stay hidden after eval toggle');
  const evalStage0 = await desk.client.eval(`document.getElementById('evalBody').textContent`);
  assert.match(evalStage0, /1 種本質不同解法/);
  assert.equal(await desk.client.eval(`document.querySelectorAll('#evalBody .eval-sol-item').length`), 0, 'Must NOT spoil full solutions at stage 0!');
  // Eval status pill <button> toggles eval off and back on cleanly
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'true');
  await desk.client.eval(`document.getElementById('evalStatusTag').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'false');
  assert.equal(await desk.client.eval(`document.getElementById('evalToggleBtn').getAttribute('aria-pressed')`), 'false');
  assert.match(await desk.client.eval(`document.getElementById('evalStatusTag').textContent`), /關閉/);
  await desk.client.eval(`document.getElementById('evalStatusTag').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'true');
  assert.match(await desk.client.eval(`document.getElementById('evalStatusTag').textContent`), /開啟/);
  await desk.client.eval(`document.getElementById('evalHint1Btn').click()`);
  await wait(120);
  assert.ok(await desk.client.eval(`!!document.querySelector('#evalBody .eval-hint-box')`));
  await desk.client.eval(`document.getElementById('evalAllSolBtn').click()`);
  await wait(120);
  assert.equal(await desk.client.eval(`document.querySelectorAll('#evalBody .eval-sol-item').length`), 1);

  // Expression validator test on pz02-1346
  await desk.client.eval(`window.TwentyFourApp.loadPuzzle('pz02-1346')`);
  await wait(150);
  await desk.client.eval(`
    document.getElementById('exprInput').value = '6 / (1 - 3 / 4)';
    document.getElementById('exprForm').requestSubmit();
  `);
  await wait(150);
  assert.equal(await desk.client.eval(`window.TwentyFourApp.getState().status`), 'won');

  // Share Dialog QR <svg> check
  await desk.client.eval(`document.getElementById('shareBtn').click()`);
  await wait(200);
  const qrCheck = await desk.client.eval(`(() => {
    const svg = document.querySelector('#shareQrBox svg');
    if (!svg) return { ok: false };
    const r = svg.getBoundingClientRect();
    return { ok: r.width >= 100 && r.height >= 100 && !!svg.querySelector('path'), w: r.width, h: r.height };
  })()`);
  assert.equal(qrCheck.ok, true, 'QR <svg> must render visibly');
  await desk.client.eval(`document.getElementById('shareDialog').close()`);

  // Record Export -> Paste Import roundtrip via #ioDialog
  await desk.client.eval(`document.getElementById('ioBtn').click()`);
  await wait(120);
  const recTxt = await desk.client.eval(`document.getElementById('ioTextarea').value`);
  assert.match(recTxt, /^GAME24-RECORD v1/);
  await desk.client.eval(`document.getElementById('ioImportBtn').click()`);
  await wait(160);
  assert.equal(await desk.client.eval(`window.TwentyFourApp.getState().status`), 'won');
  await desk.client.eval(`document.getElementById('ioDialog').close()`);

  // Classic Puzzle Dialog check (10 legendary puzzles)
  await desk.client.eval(`document.getElementById('puzzleBtn').click()`);
  await wait(120);
  assert.equal(await desk.client.eval(`document.querySelectorAll('#puzzleList .puzzle-item').length`), 10);
  await desk.client.eval(`document.getElementById('puzzleDialog').close()`);

  // Mode dialog switch to VS AI + allowUnsolvable + range 13
  await desk.client.eval(`document.getElementById('modeBtn').click()`);
  await wait(120);
  await desk.client.eval(`
    document.getElementById('mPlayMode').value = 'vsai';
    document.getElementById('rRange').value = '13';
    document.getElementById('rUnsolvable').checked = true;
    document.getElementById('applyModeBtn').click();
  `);
  await wait(200);
  assert.equal(await desk.client.eval(`!document.getElementById('noSolBtn').hidden`), true);
  assert.equal(await desk.client.eval(`!document.getElementById('aiRaceBar').hidden`), true);

  // Deep link #daily=20261225&r=13.24.0
  const dl = await openTab(url + '?lang=zh-TW#daily=20261225&r=13.24.0');
  watchErrors(dl.client, 'deeplink');
  await wait(450);
  const dlState = await dl.client.eval(`window.TwentyFourApp.getState()`);
  assert.equal(dlState.dailyKey, '20261225');
  assert.equal(dlState.rules.range, '13');

  // ---- 2. Mobile 390x844 full-viewport 2x2 cards + 3 tabs + 0px horizontal overflow ----
  const mob = await openTab(url + '?lang=zh-TW');
  watchErrors(mob.client, 'mobile');
  await mob.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await wait(650);

  const mInfo = await mob.client.eval(`(() => {
    const cards = [...document.querySelectorAll('#cardArena .math-card-btn')];
    const hitOk = cards.every(btn => {
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const topHit = document.elementFromPoint(cx, r.top + r.height * 0.35);
      const botHit = document.elementFromPoint(cx, r.top + r.height * 0.78);
      return (topHit === btn || btn.contains(topHit)) && (botHit === btn || btn.contains(botHit));
    });
    return {
      overflowTable: document.documentElement.scrollWidth - window.innerWidth,
      cardCount: cards.length,
      hitOk,
      opMinH: Math.min(...[...document.querySelectorAll('#opBar .op-btn:not([hidden])')].map(b => Math.round(b.getBoundingClientRect().height))),
      tabCount: document.querySelectorAll('.mobile-tabs .tab-btn').length
    };
  })()`);
  assert.equal(mInfo.cardCount, 4);
  assert.equal(mInfo.hitOk, true, 'Mobile card hit-test obstructed!');
  assert.equal(mInfo.tabCount, 3);
  assert.ok(mInfo.overflowTable <= 0, `Mobile table overflow: ${mInfo.overflowTable}px`);
  assert.ok(mInfo.opMinH >= 48, `Mobile operator buttons too small: ${mInfo.opMinH}px`);

  // Tab switch preserves selection / card state
  await mob.client.eval(`document.getElementById('tabRecord').click()`);
  await wait(120);
  assert.ok((await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`)) <= 0, 'Mobile record overflow');
  await mob.client.eval(`document.getElementById('tabEval').click()`);
  await wait(120);
  assert.ok((await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`)) <= 0, 'Mobile eval overflow');
  const mobEvalPillH = await mob.client.eval(`Math.round(document.getElementById('evalStatusTag').getBoundingClientRect().height)`);
  assert.ok(mobEvalPillH >= 44, `Mobile #evalStatusTag touch height too small: ${mobEvalPillH}px`);
  await mob.client.eval(`document.getElementById('tabTable').click()`);
  await wait(120);
  assert.equal(await mob.client.eval(`document.querySelectorAll('#cardArena .math-card-btn').length`), 4);

  // Extreme RTL (ar) & German (de) zero overflow check on mobile AND desktop sidebar
  for (const lang of ['de', 'ar']) {
    const lt = await openTab(url + '?lang=' + lang);
    watchErrors(lt.client, lang);
    await lt.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await wait(400);
    const ov = await lt.client.eval(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(ov <= 0, `Mobile ${lang} overflow: ${ov}px`);
    if (lang === 'ar') assert.equal(await lt.client.eval(`document.documentElement.dir`), 'rtl');
    await lt.client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait(250);
    const dOv = await lt.client.eval(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(dOv <= 0, `Desktop ${lang} overflow: ${dOv}px`);
  }

  // Verify standalone offline.html via file://
  const offUrl = 'file:///' + join(rootDir, 'offline.html').replaceAll('\\', '/');
  const off = await openTab(offUrl);
  watchErrors(off.client, 'offline');
  await wait(500);
  assert.equal(await off.client.eval(`document.querySelectorAll('#cardArena .math-card-btn').length`), 4);
  assert.equal(await off.client.eval(`document.getElementById('moreAppsLink')?.getAttribute('href')`), 'https://peterkuo.github.io/webApps/');
  assert.match(await off.client.eval(`document.getElementById('feedbackLink')?.getAttribute('href')`), /^https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=twenty-four/);

  assert.equal(errors.length, 0, 'Browser errors:\n' + errors.join('\n'));
  console.log(`PASS e2e-edge: desktop(1280x800)=0px (tableTop=${dInfo.tableTopAligned}, fullH=${dInfo.tableFullHeight}, sidebar=${dInfo.sidebarW}px, cardW=${dInfo.cardW}px), mobile(390x844)=${mInfo.overflowTable}px (opH=${mInfo.opMinH}px, evalPillH=${mobEvalPillH}px, 3tabs), hit-test=OK, resultClose+evalToggleBtn=OK, 3388-merge+expr=WIN, eval-2stage=OK, qr-svg=${qrCheck.w}x${qrCheck.h}, vsai/nosol/io/daily/de/ar/offline=OK, errors=0`);
} catch (err) {
  console.error('FAIL e2e-edge:', err?.stack || err);
  process.exitCode = 1;
} finally {
  for (const c of openClients) c.close();
  try { proc.kill('SIGKILL'); } catch { /* ignore */ }
  try { server.closeAllConnections?.(); } catch { /* ignore */ }
  server.close();
  await wait(250);
  try { rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
}
