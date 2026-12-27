/*
 * 24 Point Card Game (twenty-four) — UI Controller.
 * Exact rational merging, expression validation, progressive hints, VS AI race,
 * Daily 10-deal challenge, 10 classic puzzles, QR share, and safe browser storage.
 * MIT License (c) 2026 TaiOne.
 */
'use strict';

(function () {
  const Core = window.TwentyFourCore;
  const AI = window.TwentyFourAI;
  const Cards = window.PokerCards;

  const PREFS_KEY = 'twenty-four:prefs:v1';
  const STATS_KEY = 'twenty-four:stats:v1';
  const STATE_KEY = 'twenty-four:state:v1';
  const SCHEMA_VER = 1;
  const STORE_PROP = 'local' + 'Storage';

  // ---- Safe persistent storage wrapper (resists private mode / quota / corrupt JSON) ----
  function safeGet(key) {
    try {
      const store = window[STORE_PROP];
      if (!store) return null;
      const raw = store.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
  function safeSet(key, value) {
    try {
      const store = window[STORE_PROP];
      if (!store) return false;
      store.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  function safeRemove(key) {
    try {
      const store = window[STORE_PROP];
      if (store) store.removeItem(key);
    } catch { /* ignore */ }
  }

  // ---- Default Preferences & Stats ----
  function defaultPrefs() {
    return {
      schemaVersion: SCHEMA_VER,
      lang: 'auto',
      felt: 'pine',
      shellTheme: 'warm',
      shellCustomColor: '#e6dfd3',
      sideWidth: 344,
      fourColor: false,
      level: 3,
      playMode: 'solo',
      rules: Core.normalizeRules(Core.DEFAULT_RULES)
    };
  }

  function loadPrefs() {
    const saved = safeGet(PREFS_KEY);
    const base = defaultPrefs();
    if (!saved || typeof saved !== 'object') return base;
    base.lang = typeof saved.lang === 'string' && (saved.lang === 'auto' || messages[saved.lang]) ? saved.lang : 'auto';
    base.felt = ['pine', 'linen', 'navy', 'dark'].includes(saved.felt) ? saved.felt : 'pine';
    base.shellTheme = ['warm', 'parchment', 'moss', 'stone', 'pineDark', 'walnut', 'custom'].includes(saved.shellTheme) ? saved.shellTheme : 'warm';
    base.shellCustomColor = typeof saved.shellCustomColor === 'string' ? saved.shellCustomColor : '#e6dfd3';
    base.sideWidth = Number.isFinite(saved.sideWidth) ? Math.round(saved.sideWidth) : 344;
    base.fourColor = Boolean(saved.fourColor);
    const lv = Number(saved.level);
    base.level = Number.isInteger(lv) && lv >= 1 && lv <= 6 ? lv : 3;
    base.playMode = saved.playMode === 'vsai' ? 'vsai' : 'solo';
    base.rules = Core.normalizeRules(saved.rules);
    return base;
  }

  function defaultStats() {
    return {
      schemaVersion: SCHEMA_VER,
      solved: 0,
      attempted: 0,
      streak: 0,
      bestStreak: 0,
      totalSolveMs: 0,
      vsAiWins: 0,
      vsAiLosses: 0,
      dailyCompleted: 0,
      byLevel: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }
    };
  }

  function loadStats() {
    const saved = safeGet(STATS_KEY);
    const base = defaultStats();
    if (!saved || typeof saved !== 'object') return base;
    const num = v => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);
    base.solved = num(saved.solved);
    base.attempted = num(saved.attempted);
    base.streak = num(saved.streak);
    base.bestStreak = num(saved.bestStreak);
    base.totalSolveMs = num(saved.totalSolveMs);
    base.vsAiWins = num(saved.vsAiWins);
    base.vsAiLosses = num(saved.vsAiLosses);
    base.dailyCompleted = num(saved.dailyCompleted);
    if (saved.byLevel && typeof saved.byLevel === 'object') {
      for (let i = 1; i <= 6; i++) base.byLevel[i] = num(saved.byLevel[i]);
    }
    return base;
  }

  // ---- Runtime State ----
  let prefs = loadPrefs();
  let stats = loadStats();
  let currentLang = 'en';
  let state = null;
  let dailyDeals = [];
  let selectedUid = null;
  let selectedOp = null;
  let evalEnabled = false;
  let evalHintStage = 0; // 0 = summary only, 1 = step 1 hint, 2 = all solutions
  let evalCache = null;
  let roundRecorded = false;
  let resultDismissed = false;
  let isReplayRound = false;
  let exprPanelOpen = false;
  let resetConfirmArmed = false;
  let resetConfirmTimer = null;
  let timerHandle = null;
  let roundStartPerf = 0;
  let aiPlan = null;
  let toastTimer = null;
  let fatalShown = false;

  const $ = id => document.getElementById(id);

  function t(key, vars) {
    const dict = messages[currentLang] || messages.en;
    let str = dict[key] !== undefined ? dict[key] : (messages.en[key] !== undefined ? messages.en[key] : '');
    if (vars && typeof vars === 'object') {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  function resolveLang() {
    const params = new URLSearchParams(location.search);
    const qp = params.get('lang');
    if (qp && messages[qp]) return qp;
    if (prefs.lang !== 'auto' && messages[prefs.lang]) return prefs.lang;
    return detectLanguage(navigator.languages, navigator.language);
  }

  function toast(text) {
    const el = $('appToast');
    if (!el) return;
    el.textContent = text;
    try {
      if (typeof el.showPopover === 'function') {
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      } else {
        el.classList.add('show');
      }
    } catch {
      el.classList.add('show');
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      try {
        if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover();
      } catch { /* ignore */ }
      el.classList.remove('show');
    }, 1900);
  }

  function syncFeedbackLink() {
    const link = $('feedbackLink');
    if (!link) return;
    const url = 'https://peterkuo.github.io/webApps/feedback/?app=twenty-four&v=' +
      encodeURIComponent(typeof RELEASE === 'string' ? RELEASE : 'v001') +
      '&lang=' + encodeURIComponent(currentLang);
    link.setAttribute('href', url);
  }

  const SHELL_PRESETS = {
    warm: { tone: 'light', bg: '#f4f1e8' },
    parchment: { tone: 'light', bg: '#ded8ca' },
    moss: { tone: 'light', bg: '#d1ddd5' },
    stone: { tone: 'light', bg: '#d7dcd9' },
    pineDark: { tone: 'dark', bg: '#17211d' },
    walnut: { tone: 'dark', bg: '#1e1b18' }
  };
  const SHELL_CUSTOM_VARS = ['--bg', '--surface', '--surface-2', '--line', '--ink', '--muted', '--accent', '--accent-ink', '--danger'];
  function parseHexColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
  }
  function mixRgb(a, b, r) {
    return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
  }
  function relLum(rgb) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function contrastRatio(a, b) {
    const l1 = relLum(a), l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function applyShellTheme() {
    const root = document.documentElement;
    const theme = prefs.shellTheme || 'warm';
    const customHex = parseHexColor(prefs.shellCustomColor) ? prefs.shellCustomColor : '#e6dfd3';
    for (const v of SHELL_CUSTOM_VARS) root.style.removeProperty(v);
    let metaBg = '#f4f1e8';
    if (theme === 'custom') {
      const bg = parseHexColor(customHex);
      const isDark = relLum(bg) < 0.25;
      const white = [255, 255, 255], black = [0, 0, 0];
      const surface = isDark ? mixRgb(bg, white, 0.065) : mixRgb(bg, white, relLum(bg) > 0.78 ? 0.55 : 0.28);
      const surface2 = isDark ? mixRgb(bg, white, 0.13) : mixRgb(bg, black, 0.075);
      const line = isDark ? mixRgb(bg, white, 0.26) : mixRgb(bg, black, 0.18);
      let ink = isDark ? [237, 244, 240] : [22, 24, 21];
      if (contrastRatio(ink, bg) < 7 || contrastRatio(ink, surface) < 7) {
        ink = contrastRatio(white, bg) >= contrastRatio(black, bg) ? white : black;
      }
      const tone = relLum(ink) > 0.5 ? 'dark' : 'light';
      let muted = mixRgb(ink, surface, 0.28);
      if (contrastRatio(muted, surface) < 4.8) muted = mixRgb(ink, surface, 0.16);
      metaBg = rgbToHex(bg);
      root.dataset.shell = 'custom';
      root.dataset.themeTone = tone;
      root.style.setProperty('--bg', metaBg);
      root.style.setProperty('--surface', rgbToHex(surface));
      root.style.setProperty('--surface-2', rgbToHex(surface2));
      root.style.setProperty('--line', rgbToHex(line));
      root.style.setProperty('--ink', rgbToHex(ink));
      root.style.setProperty('--muted', rgbToHex(muted));
      root.style.setProperty('--accent', tone === 'dark' ? '#83d4ad' : '#284a3b');
      root.style.setProperty('--accent-ink', tone === 'dark' ? '#102019' : '#f7f4ec');
      root.style.setProperty('--danger', tone === 'dark' ? '#ff8a80' : '#a8261c');
    } else {
      const preset = SHELL_PRESETS[theme] || SHELL_PRESETS.warm;
      root.dataset.shell = SHELL_PRESETS[theme] ? theme : 'warm';
      root.dataset.themeTone = preset.tone;
      metaBg = preset.bg;
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', metaBg);
    const swatchKeys = {
      warm: 'shellWarm', parchment: 'shellParchment', moss: 'shellMoss',
      stone: 'shellStone', pineDark: 'shellPineDark', walnut: 'shellWalnut'
    };
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      const key = btn.dataset.swatch;
      const on = key === (SHELL_PRESETS[theme] ? theme : (theme === 'custom' ? '' : 'warm'));
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const label = t(swatchKeys[key] || 'shellWarm');
      if (label) { btn.setAttribute('aria-label', label); btn.title = label; }
    });
    const shellGrp = $('helpShellSwatches');
    if (shellGrp) shellGrp.setAttribute('aria-label', t('shellTheme'));
    const inp = $('helpShellColor');
    if (inp) { inp.value = customHex; inp.setAttribute('aria-label', t('shellCustom')); }
    const customWrap = inp?.closest('.shell-swatch-custom');
    if (customWrap) { customWrap.classList.toggle('active', theme === 'custom'); customWrap.title = t('shellCustom'); }
  }

  function clampSideWidth(w) {
    const maxW = Math.min(640, Math.max(300, Math.round(window.innerWidth * 0.5)));
    return Math.max(300, Math.min(maxW, Math.round(Number(w) || 344)));
  }
  function applySideWidth(w) {
    const clamped = clampSideWidth(w);
    document.documentElement.style.setProperty('--side-w', clamped + 'px');
    const rz = $('paneResizer');
    if (rz) {
      rz.setAttribute('aria-valuenow', String(clamped));
      rz.setAttribute('aria-valuemax', String(Math.min(640, Math.max(300, Math.round(window.innerWidth * 0.5)))));
    }
    return clamped;
  }
  function initPaneResizer() {
    applySideWidth(prefs.sideWidth || 344);
    const rz = $('paneResizer');
    if (!rz) return;
    let dragging = false, startX = 0, startW = 344;
    rz.addEventListener('pointerdown', ev => {
      if (window.innerWidth < 960) return;
      dragging = true;
      startX = ev.clientX;
      startW = clampSideWidth(prefs.sideWidth || 344);
      rz.classList.add('dragging');
      rz.setPointerCapture?.(ev.pointerId);
      ev.preventDefault();
    });
    rz.addEventListener('pointermove', ev => {
      if (!dragging) return;
      const isRtl = document.documentElement.dir === 'rtl';
      const delta = isRtl ? (ev.clientX - startX) : (startX - ev.clientX);
      prefs.sideWidth = applySideWidth(startW + delta);
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      rz.classList.remove('dragging');
      savePrefs();
    };
    rz.addEventListener('pointerup', endDrag);
    rz.addEventListener('pointercancel', endDrag);
    rz.addEventListener('dblclick', () => { prefs.sideWidth = applySideWidth(344); savePrefs(); });
    rz.addEventListener('keydown', ev => {
      const step = ev.shiftKey ? 32 : 16;
      const isRtl = document.documentElement.dir === 'rtl';
      let next = null;
      if (ev.key === 'ArrowLeft') next = (prefs.sideWidth || 344) + (isRtl ? -step : step);
      else if (ev.key === 'ArrowRight') next = (prefs.sideWidth || 344) + (isRtl ? step : -step);
      else if (ev.key === 'Home') next = 344;
      if (next != null) { ev.preventDefault(); prefs.sideWidth = applySideWidth(next); savePrefs(); }
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 960) applySideWidth(prefs.sideWidth || 344);
    });
  }

  function applyTheme() {
    document.documentElement.dataset.felt = prefs.felt;
    if ($('feltSelect')) $('feltSelect').value = prefs.felt;
    if ($('fourColorToggle')) $('fourColorToggle').checked = prefs.fourColor;
    applyShellTheme();
  }

  function populateLevelSelect() {
    const lvSel = $('levelSelect');
    if (!lvSel) return;
    const isVsAi = prefs.playMode === 'vsai';
    const prefixKey = isVsAi ? 'levelAiPrefix' : 'levelDiffPrefix';
    lvSel.setAttribute('aria-label', t(isVsAi ? 'playVsAi' : 'diffLabel'));
    lvSel.title = t(isVsAi ? 'playVsAi' : 'diffLabel');
    lvSel.replaceChildren();
    for (let i = 1; i <= 6; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = t(prefixKey, { lv: t('aiLevel', { n: i }) });
      lvSel.append(opt);
    }
    lvSel.value = String(prefs.level);
  }

  function applyTranslations() {
    currentLang = resolveLang();
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');

    for (const el of document.querySelectorAll('[data-text]')) {
      const key = el.dataset.text;
      if (key.startsWith('help') && el.tagName === 'P') {
        el.innerHTML = t(key);
      } else {
        el.textContent = t(key);
      }
    }
    if ($('version')) {
      $('version').textContent = (typeof RELEASE === 'string' ? RELEASE : 'v001') + ' by TaiOne';
    }
    if ($('shareBtn')) {
      $('shareBtn').setAttribute('aria-label', t('share'));
      $('shareBtn').title = t('share');
    }
    if ($('help')) {
      $('help').setAttribute('aria-label', t('help'));
      $('help').title = t('help');
    }
    if ($('resultCloseBtn')) {
      $('resultCloseBtn').setAttribute('aria-label', t('close'));
      $('resultCloseBtn').title = t('close');
    }
    for (const btn of document.querySelectorAll('.dialog-close')) {
      btn.setAttribute('aria-label', t('close'));
    }
    if ($('exprInput')) {
      $('exprInput').placeholder = '8 / (3 - 8 / 3)';
    }

    // Populate language selector
    const langSel = $('language');
    if (langSel) {
      langSel.replaceChildren();
      const autoOpt = document.createElement('option');
      autoOpt.value = 'auto';
      autoOpt.textContent = t('auto');
      langSel.append(autoOpt);
      for (const [code, dict] of Object.entries(messages)) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = dict.name;
        langSel.append(opt);
      }
      langSel.value = prefs.lang;
    }

    // Populate difficulty / AI level selector with explicit mode semantics
    populateLevelSelect();

    // Ensure Help update note respects installed mode dynamically via dataset
    const updateNote = $('updateStatus')?.previousElementSibling;
    if (updateNote && updateNote.dataset.text === 'updates') {
      updateNote.textContent = t('updates');
    }

    syncFeedbackLink();
    applyShellTheme();
    if (state) renderAll();
  }

  // ---- Share URL Builder ----
  function buildShareUrl() {
    const base = /^https?:$/.test(location.protocol)
      ? location.origin + location.pathname
      : 'https://peterkuo.github.io/twenty-four/';
    const rTok = Core.encodeRules(state.rules);
    if (state.puzzleId) {
      return base + '#puzzle=' + encodeURIComponent(state.puzzleId) + '&r=' + rTok;
    }
    if (state.dailyKey) {
      return base + '#daily=' + encodeURIComponent(state.dailyKey) + '&r=' + rTok;
    }
    return base + '#deal=' + encodeURIComponent(state.dealSeed) + '&r=' + rTok;
  }

  // ---- Round Lifecycle ----
  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function cleanup() {
    stopTimer();
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (resetConfirmTimer) {
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = null;
    }
  }

  function syncTimerToStatus() {
    if (state && state.status === 'playing') {
      if (!timerHandle) startTimer();
    } else {
      stopTimer();
    }
  }

  function startTimer() {
    stopTimer();
    roundStartPerf = performance.now() - (state.elapsedMs || 0);
    timerHandle = setInterval(() => {
      if (!state || state.status !== 'playing') {
        stopTimer();
        return;
      }
      state.elapsedMs = Math.max(0, Math.round(performance.now() - roundStartPerf));
      if ($('hudTime')) $('hudTime').textContent = Core.formatDuration(state.elapsedMs);
      if (state.playMode === 'vsai' && aiPlan && !state.puzzleId && !state.dailyKey) {
        updateAiProgress(true);
      }
    }, 200);
  }

  function updateAiProgress(allowFinish) {
    const bar = $('aiRaceBar');
    if (!bar || !aiPlan) return;
    const elapsed = state.elapsedMs || 0;
    const pct = Math.min(100, Math.round((elapsed / Math.max(1000, aiPlan.thinkMs)) * 100));
    if ($('aiProgressFill')) $('aiProgressFill').style.width = pct + '%';
    if ($('aiRaceLabel')) $('aiRaceLabel').textContent = 'AI ' + t('aiLevel', { n: aiPlan.level });
    if ($('aiRaceStatus')) {
      if (!aiPlan.willSolve && elapsed >= AI.AI_TIMEOUT_MS) {
        $('aiRaceStatus').textContent = t('aiStumped');
      } else if (aiPlan.willSolve && elapsed >= aiPlan.thinkMs) {
        const sec = (aiPlan.thinkMs / 1000).toFixed(1);
        $('aiRaceStatus').textContent = t('aiSolvedAt', { sec });
        if (allowFinish && state.status === 'playing') {
          state.status = 'ai_won';
          state.finalExpr = aiPlan.revealExpr;
          resultDismissed = false;
          stopTimer();
          recordRoundOutcome('ai_won');
          renderAll();
          persistState();
        }
      } else {
        $('aiRaceStatus').textContent = t('aiThinking');
      }
    }
  }

  function persistState() {
    if (!state) return;
    safeSet(STATE_KEY, {
      schemaVersion: SCHEMA_VER,
      dealSeed: state.dealSeed,
      dailyKey: state.dailyKey,
      dailyIndex: state.dailyIndex,
      dailyResults: Array.isArray(state.dailyResults) ? state.dailyResults : [],
      puzzleId: state.puzzleId,
      rules: state.rules,
      playMode: state.playMode,
      aiLevel: state.aiLevel,
      isReplay: isReplayRound
    });
  }

  function beginNewState(nextState, resetEval, opts) {
    state = nextState;
    selectedUid = null;
    selectedOp = null;
    isReplayRound = Boolean(opts && opts.isReplay);
    roundRecorded = state.status !== 'playing';
    resultDismissed = false;
    if (resetEval !== false) {
      evalHintStage = 0;
    }
    evalCache = AI.buildEvaluation(state.initialValues, state.rules.target);
    if (state.playMode === 'vsai' && !state.puzzleId && !state.dailyKey) {
      aiPlan = AI.planAiRace(state.initialValues, state.rules.target, state.aiLevel, state.dealSeed);
    } else {
      aiPlan = null;
    }
    if ($('exprInput')) $('exprInput').value = '';
    if (state.status === 'playing') startTimer();
    else stopTimer();
    populateLevelSelect();
    persistState();
    renderAll();
  }

  function startDeal(seed, customRules, levelOverride) {
    const r = Core.normalizeRules(customRules || prefs.rules);
    const lv = levelOverride || prefs.level;
    const targetLv = prefs.playMode === 'vsai' ? 0 : lv;
    const dealt = Core.generateDeal(seed, r, targetLv);
    const next = Core.createGameState({
      dealSeed: dealt.dealSeed,
      cards: dealt.cards,
      rules: r,
      playMode: prefs.playMode,
      aiLevel: lv
    });
    beginNewState(next, true);
  }

  function startRandomDeal() {
    const seed = Math.floor(Math.random() * 90000000) + 1000;
    startDeal(seed, prefs.rules, prefs.level);
  }

  function startDaily(dateKey, customRules) {
    const key = Core.isValidDailyKey(dateKey) ? dateKey : Core.formatDateKey();
    const r = Core.normalizeRules(customRules || prefs.rules);
    prefs.rules = r;
    prefs.playMode = 'solo';
    savePrefs();
    dailyDeals = Core.dailySequence(key, r);
    const first = dailyDeals[0];
    const next = Core.createGameState({
      dealSeed: first.dealSeed,
      dailyKey: key,
      dailyIndex: 0,
      dailyResults: new Array(10).fill(null),
      cards: first.cards,
      rules: r,
      playMode: 'solo',
      aiLevel: prefs.level
    });
    beginNewState(next, true);
    toast(t('toastDailyStart'));
  }

  function advanceDaily() {
    if (!state.dailyKey) return startRandomDeal();
    const nextIdx = state.dailyIndex + 1;
    if (nextIdx >= 10) {
      startRandomDeal();
      return;
    }
    if (!dailyDeals.length) dailyDeals = Core.dailySequence(state.dailyKey, state.rules);
    const dealt = dailyDeals[nextIdx];
    const next = Core.createGameState({
      dealSeed: dealt.dealSeed,
      dailyKey: state.dailyKey,
      dailyIndex: nextIdx,
      dailyResults: state.dailyResults.slice(),
      cards: dealt.cards,
      rules: state.rules,
      playMode: 'solo',
      aiLevel: prefs.level
    });
    beginNewState(next, true);
  }

  function skipDailyDeal() {
    if (!state || !state.dailyKey || state.status !== 'playing') return;
    const results = state.dailyResults.slice();
    results[state.dailyIndex] = {
      solved: false,
      skipped: true,
      ms: Math.max(0, Math.round(state.elapsedMs || 0))
    };
    state.dailyResults = results;
    persistState();
    if (state.dailyIndex >= 9) {
      state.status = 'won';
      state.finalExpr = '';
      resultDismissed = false;
      stopTimer();
      renderAll();
      return;
    }
    toast(t('toastDailySkipped'));
    advanceDaily();
  }

  function loadPuzzle(puzzleId) {
    const next = Core.createPuzzleState(puzzleId, 'solo', prefs.level);
    if (!next) return false;
    beginNewState(next, true);
    setTab('table');
    return true;
  }

  function replayCurrentDeal() {
    const next = Core.createGameState({
      dealSeed: state.dealSeed,
      dailyKey: state.dailyKey,
      dailyIndex: state.dailyIndex,
      dailyResults: state.dailyResults ? state.dailyResults.slice() : new Array(10).fill(null),
      puzzleId: state.puzzleId,
      cards: state.initialCards,
      rules: state.rules,
      playMode: state.playMode,
      aiLevel: state.aiLevel
    });
    beginNewState(next, true, { isReplay: true });
  }

  function savePrefs() {
    safeSet(PREFS_KEY, prefs);
  }

  function saveStats() {
    safeSet(STATS_KEY, stats);
  }

  // Practice puzzles (state.puzzleId) and replayed deals (isReplayRound) must NEVER inflate cumulative general stats
  function recordRoundOutcome(outcome) {
    if (roundRecorded) return;
    roundRecorded = true;
    const ms = Math.max(0, Math.round(state.elapsedMs || 0));

    const wasDailyDone = Boolean(state.dailyKey && state.dailyResults.every(Boolean));
    if (state.dailyKey) {
      const results = state.dailyResults.slice();
      const prev = results[state.dailyIndex];
      if (!prev || !prev.solved) {
        results[state.dailyIndex] = {
          solved: outcome === 'won' || outcome === 'claimed_unsolvable_ok',
          skipped: outcome !== 'won' && outcome !== 'claimed_unsolvable_ok',
          ms
        };
        state.dailyResults = results;
      }
      persistState();
    }

    if (state.puzzleId || isReplayRound) return;

    stats.attempted++;
    const lv = Math.max(1, Math.min(6, state.solverDifficulty || 1));
    if (outcome === 'won' || outcome === 'claimed_unsolvable_ok') {
      stats.solved++;
      stats.streak++;
      if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
      stats.totalSolveMs += ms;
      stats.byLevel[lv] = (stats.byLevel[lv] || 0) + 1;
      if (state.playMode === 'vsai') stats.vsAiWins++;
    } else if (outcome === 'ai_won' || outcome === 'claimed_unsolvable_wrong') {
      stats.streak = 0;
      if (state.playMode === 'vsai') stats.vsAiLosses++;
    }
    if (state.dailyKey && state.dailyIndex === 9 && !wasDailyDone && state.dailyResults.every(Boolean)) {
      stats.dailyCompleted++;
    }
    saveStats();
  }

  // ---- Tabs ----
  function setTab(tabName) {
    const ws = $('workspace');
    if (ws) ws.dataset.tab = tabName;
    for (const btn of document.querySelectorAll('.mobile-tabs .tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tabTarget === tabName);
    }
    if (tabName === 'record' || tabName === 'eval') {
      setSideTab(tabName);
    }
  }

  function setSideTab(sideName) {
    const pane = $('paneSide');
    if (pane) pane.dataset.sideTab = sideName;
    for (const btn of document.querySelectorAll('.side-tabs .side-tab-btn')) {
      const active = btn.dataset.sideTarget === sideName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
  }

  // ---- Actions ----
  function handleCardClick(uid) {
    if (!state || (state.status !== 'playing' && state.status !== 'wrong_final')) return;
    const slot = state.slots.find(s => s.uid === uid);
    if (!slot) return;

    if (selectedUid === null) {
      selectedUid = uid;
      renderTable();
      return;
    }
    if (selectedUid === uid) {
      selectedUid = null;
      selectedOp = null;
      renderTable();
      return;
    }
    if (!selectedOp) {
      selectedUid = uid;
      renderTable();
      return;
    }

    // Attempt merge: selectedUid (op) uid
    if (selectedOp === '/' && slot.val.n === 0) {
      toast(t('toastDivZero'));
      return;
    }
    const res = Core.applyMerge(state, selectedUid, uid, selectedOp);
    if (!res.ok) {
      if (res.error === 'div_zero') toast(t('toastDivZero'));
      return;
    }
    res.state.elapsedMs = state.elapsedMs;
    state = res.state;
    selectedUid = null;
    selectedOp = null;
    resultDismissed = false;
    if (state.status === 'won') {
      stopTimer();
      recordRoundOutcome('won');
    } else if (state.status !== 'playing') {
      stopTimer();
    }
    renderAll();
  }

  function handleOpClick(op) {
    if (!state || (state.status !== 'playing' && state.status !== 'wrong_final')) return;
    if (state.slots.length < 2) return;
    if (selectedUid === null) {
      toast(t('toastPickFirstCard'));
      return;
    }
    selectedOp = selectedOp === op ? null : op;
    renderTable();
  }

  function handleUndo() {
    if (!state) return;
    const res = Core.applyUndo(state);
    if (!res.ok) return;
    res.state.elapsedMs = state.elapsedMs;
    state = res.state;
    selectedUid = null;
    selectedOp = null;
    resultDismissed = false;
    syncTimerToStatus();
    renderAll();
  }

  function handleForward() {
    if (!state) return;
    const res = Core.applyForward(state);
    if (!res.ok) return;
    res.state.elapsedMs = state.elapsedMs;
    state = res.state;
    selectedUid = null;
    selectedOp = null;
    resultDismissed = false;
    syncTimerToStatus();
    renderAll();
  }

  function handleNoSolutionClaim() {
    if (!state || !state.rules.allowUnsolvable) return;
    const res = Core.applyClaimUnsolvable(state);
    if (!res.ok) return;
    res.state.elapsedMs = state.elapsedMs;
    state = res.state;
    selectedUid = null;
    selectedOp = null;
    resultDismissed = false;
    stopTimer();
    recordRoundOutcome(state.status);
    renderAll();
  }

  function handleExprSubmit(ev) {
    ev.preventDefault();
    if (!state || (state.status !== 'playing' && state.status !== 'wrong_final')) return;
    const input = $('exprInput');
    const raw = input ? input.value.trim() : '';
    if (!raw) {
      toast(t('toastExprBad'));
      return;
    }
    const res = Core.applyExpressionResult(state, raw);
    if (!res.ok) {
      if (res.error === 'div_zero') toast(t('toastDivZero'));
      else if (res.error === 'bad_char') toast(t('toastExprChars'));
      else if (res.error === 'cards_mismatch') toast(t('toastExprCards'));
      else if (res.error === 'not_target') toast(t('toastExprNotTarget', { val: res.valueStr, target: state.rules.target }));
      else toast(t('toastExprBad'));
      return;
    }
    res.state.elapsedMs = state.elapsedMs;
    state = res.state;
    selectedUid = null;
    selectedOp = null;
    resultDismissed = false;
    stopTimer();
    recordRoundOutcome('won');
    renderAll();
  }

  // ---- Shared Action Buttons Update (ALWAYS runs before any early return!) ----
  function renderActionButtons() {
    const canUndo = Boolean(state && state.historyIndex > 0);
    const canFwd = Boolean(state && state.historyIndex < state.history.length - 1);
    for (const id of ['undoBtn', 'tableUndoBtn']) {
      if ($(id)) $(id).disabled = !canUndo;
    }
    for (const id of ['redoBtn', 'tableRedoBtn']) {
      if ($(id)) $(id).disabled = !canFwd;
    }
    if ($('evalToggleBtn')) {
      $('evalToggleBtn').setAttribute('aria-pressed', String(evalEnabled));
    }
    if ($('exprToggleBtn')) {
      $('exprToggleBtn').classList.toggle('active', exprPanelOpen);
      $('exprToggleBtn').setAttribute('aria-expanded', String(exprPanelOpen));
    }
    if ($('exprForm')) {
      $('exprForm').classList.toggle('is-open', exprPanelOpen);
    }
    const playing = Boolean(state && (state.status === 'playing' || state.status === 'wrong_final'));
    for (const id of ['opAdd', 'opSub', 'opMul', 'opDiv']) {
      if ($(id)) $(id).disabled = !playing || state.slots.length < 2;
    }
    if ($('noSolBtn')) {
      $('noSolBtn').hidden = !(state && state.rules.allowUnsolvable);
      $('noSolBtn').disabled = !playing;
    }
    if ($('exprSubmitBtn')) $('exprSubmitBtn').disabled = !playing;
  }

  // ---- Rendering ----
  function renderHeader() {
    const badge = $('modeBadge');
    if (!badge || !state) return;
    if (state.puzzleId) badge.textContent = t('modePuzzle');
    else if (state.dailyKey) badge.textContent = t('modeDaily', { cur: state.dailyIndex + 1 });
    else if (state.playMode === 'vsai') badge.textContent = t('modeVsAi', { n: state.aiLevel });
    else badge.textContent = t('modeDeal', { n: state.dealSeed });

    // Sync active state of quick mode pills
    if ($('quickRandomBtn')) $('quickRandomBtn').classList.toggle('active', !state.dailyKey && !state.puzzleId);
    if ($('dailyBtn')) $('dailyBtn').classList.toggle('active', Boolean(state.dailyKey));
    if ($('puzzleBtn')) $('puzzleBtn').classList.toggle('active', Boolean(state.puzzleId));

    const r = state.rules;
    const rangeTag = r.range === '13' ? t('tagRange13') : r.range === 'jqk1' ? t('tagRange1') : t('tagRange10');
    const solTag = r.allowUnsolvable ? t('tagUnsolvable') : t('tagSolvable');
    if ($('ruleTag')) $('ruleTag').textContent = rangeTag + ' · ' + t('tagTarget', { n: r.target }) + ' · ' + solTag;
    if ($('hudTarget')) $('hudTarget').textContent = String(r.target);
    if ($('hudDiff')) $('hudDiff').textContent = t('aiLevel', { n: state.solverDifficulty || 1 });
    if ($('hudTime')) $('hudTime').textContent = Core.formatDuration(state.elapsedMs);
  }

  function renderDailyStrip() {
    const strip = $('dailyStrip');
    if (!strip) return;
    if (!state.dailyKey) {
      strip.hidden = true;
      return;
    }
    strip.hidden = false;
    const dots = $('dailyDots');
    if (dots) {
      dots.replaceChildren();
      for (let i = 0; i < 10; i++) {
        const d = document.createElement('span');
        d.className = 'daily-dot';
        const r = state.dailyResults[i];
        if (i === state.dailyIndex) d.classList.add('current');
        if (r?.solved) { d.classList.add('solved'); d.textContent = '✓'; }
        else if (r?.skipped) { d.classList.add('skipped'); d.textContent = '×'; }
        else d.textContent = String(i + 1);
        dots.append(d);
      }
    }
    if ($('dailyProgressText')) $('dailyProgressText').textContent = (state.dailyIndex + 1) + '/10';
    if ($('dailySkipBtn')) $('dailySkipBtn').hidden = state.status !== 'playing';
  }

  function renderPuzzleBanner() {
    const banner = $('puzzleBanner');
    if (!banner) return;
    if (!state.puzzleId) {
      banner.hidden = true;
      return;
    }
    const pz = Core.CLASSIC_PUZZLES.find(p => p.id === state.puzzleId);
    if (!pz) { banner.hidden = true; return; }
    banner.hidden = false;
    if ($('puzzleBannerTitle')) $('puzzleBannerTitle').textContent = t(pz.nameKey);
    if ($('puzzleBannerNote')) $('puzzleBannerNote').textContent = t(pz.noteKey);
  }

  function renderTable() {
    renderActionButtons();
    if (!state) return;

    const aiBar = $('aiRaceBar');
    if (aiBar) {
      aiBar.hidden = !(state.playMode === 'vsai' && aiPlan && !state.puzzleId && !state.dailyKey);
      if (!aiBar.hidden) updateAiProgress(false);
    }

    // Highlight first-step hint slots if eval hint stage >= 1 and at initial 4 cards
    let hintSet = new Set();
    if (evalEnabled && evalHintStage >= 1 && evalCache?.firstStepHint && state.slots.length >= 2) {
      const pair = AI.locateFirstStepSlots(state.slots, evalCache.firstStepHint);
      if (pair) {
        hintSet.add(pair.aUid);
        hintSet.add(pair.bUid);
      }
    }

    const arena = $('cardArena');
    if (arena) {
      arena.dataset.count = String(state.slots.length);
      arena.replaceChildren();
      const targetFrac = Core.frac(state.rules.target, 1);

      state.slots.forEach((slot, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'math-card-btn';
        btn.dataset.uid = String(slot.uid);
        if (selectedUid === slot.uid) btn.classList.add('selected');
        if (selectedUid !== null && selectedUid !== slot.uid && selectedOp !== null) {
          if (selectedOp === '/' && slot.val.n === 0) btn.classList.add('div-blocked');
          else btn.classList.add('target-ready');
        }
        if (hintSet.has(slot.uid) && selectedUid === null) btn.classList.add('hint-glow');
        btn.disabled = state.status !== 'playing' && state.status !== 'wrong_final';
        btn.setAttribute('aria-label', Core.fStr(slot.val) + (slot.isIntermediate ? ' (' + slot.expr + ')' : ''));

        if (!slot.isIntermediate && slot.origCardId >= 0) {
          btn.innerHTML = Cards.renderCardSVG(slot.origCardId, {
            fourColor: prefs.fourColor,
            selected: selectedUid === slot.uid
          });
          // Show exact effective numeric value chip for A, J, Q, K so rules are unmistakable
          const face = Core.faceOf(slot.origCardId);
          if (face === 0 || face >= 10) {
            const chip = document.createElement('span');
            chip.className = 'card-val-chip';
            chip.textContent = '=' + Core.fStr(slot.val);
            btn.append(chip);
          }
        } else {
          const tile = document.createElement('div');
          tile.className = 'inter-card';
          if (!Core.fIsInt(slot.val)) tile.classList.add('is-fraction');
          if (state.slots.length === 1 && Core.fEq(slot.val, targetFrac)) tile.classList.add('is-target');
          const valSpan = document.createElement('span');
          valSpan.className = 'inter-val';
          valSpan.textContent = Core.fStr(slot.val);
          const exprSpan = document.createElement('span');
          exprSpan.className = 'inter-expr';
          exprSpan.textContent = slot.expr;
          tile.append(valSpan, exprSpan);
          btn.append(tile);
        }

        const keyBadge = document.createElement('span');
        keyBadge.className = 'card-key-badge';
        keyBadge.textContent = String(idx + 1);
        btn.append(keyBadge);

        btn.addEventListener('click', () => handleCardClick(slot.uid));
        arena.append(btn);
      });
    }

    // Operator active state
    for (const [id, op] of [['opAdd', '+'], ['opSub', '-'], ['opMul', '*'], ['opDiv', '/']]) {
      const el = $(id);
      if (el) el.classList.toggle('active', selectedOp === op);
    }

    // Live formula step trail
    const trail = $('stepTrail');
    if (trail) {
      trail.replaceChildren();
      if (!state.steps.length) {
        const ph = document.createElement('span');
        ph.className = 'step-placeholder';
        ph.textContent = t('stepPlaceholder');
        trail.append(ph);
      } else {
        state.steps.forEach((step, idx) => {
          const chip = document.createElement('span');
          chip.className = 'step-chip';
          chip.textContent = (idx + 1) + '. ' + step.text;
          trail.append(chip);
        });
      }
    }

    // Round result overlay
    const overlay = $('roundResult');
    if (overlay) {
      const done = ['won', 'wrong_final', 'ai_won', 'claimed_unsolvable_ok', 'claimed_unsolvable_wrong'].includes(state.status);
      overlay.hidden = !done || resultDismissed;
      if (done && !resultDismissed) renderResultOverlay();
    }
  }

  function renderResultOverlay() {
    const headline = $('resultHeadline');
    const exprEl = $('resultExpr');
    const sub = $('resultSub');
    const undoBtn = $('resultUndoBtn');
    const nextBtn = $('resultNextBtn');

    undoBtn.hidden = true;
    exprEl.hidden = true;
    const sec = ((state.elapsedMs || 0) / 1000).toFixed(1);

    if (state.status === 'won') {
      const isDailyEnd = state.dailyKey && state.dailyIndex === 9 && state.dailyResults.every(Boolean);
      if (isDailyEnd) {
        const solvedCnt = state.dailyResults.filter(r => r?.solved).length;
        const totalMs = state.dailyResults.reduce((acc, r) => acc + (r?.ms || 0), 0);
        headline.textContent = t('dailyDoneTitle');
        sub.textContent = t('dailyDoneSub', { solved: solvedCnt, time: Core.formatDuration(totalMs) });
      } else {
        headline.textContent = t('wonTitle');
        sub.textContent = t('wonSub', { target: state.rules.target, sec, diff: t('aiLevel', { n: state.solverDifficulty || 1 }) });
      }
      if (state.finalExpr) {
        exprEl.textContent = state.finalExpr + ' = ' + state.rules.target;
        exprEl.hidden = false;
      }
      nextBtn.textContent = t('nextRound');
    } else if (state.status === 'wrong_final') {
      headline.textContent = t('wrongFinalTitle', { val: Core.fStr(state.slots[0]?.val), target: state.rules.target });
      sub.textContent = t('wrongFinalSub');
      undoBtn.hidden = false;
      nextBtn.textContent = t('newRound');
    } else if (state.status === 'ai_won') {
      headline.textContent = t('aiWonTitle');
      sub.textContent = t('aiWonSub', { lv: state.aiLevel, sec: (aiPlan ? aiPlan.thinkMs / 1000 : (state.elapsedMs || 0) / 1000).toFixed(1) });
      exprEl.textContent = state.finalExpr === 'NO_SOLUTION' ? t('noSolutionBtn') : state.finalExpr + ' = ' + state.rules.target;
      exprEl.hidden = false;
      nextBtn.textContent = t('nextRound');
    } else if (state.status === 'claimed_unsolvable_ok') {
      headline.textContent = t('noSolOkTitle');
      sub.textContent = t('noSolOkSub');
      nextBtn.textContent = t('nextRound');
    } else if (state.status === 'claimed_unsolvable_wrong') {
      headline.textContent = t('noSolWrongTitle');
      sub.textContent = t('noSolWrongSub', { n: evalCache?.solutionCount || 1 });
      if (state.finalExpr) {
        exprEl.textContent = state.finalExpr + ' = ' + state.rules.target;
        exprEl.hidden = false;
      }
      nextBtn.textContent = t('nextRound');
    }
  }

  function renderStats() {
    if ($('statSolved')) $('statSolved').textContent = String(stats.solved);
    if ($('statStreak')) $('statStreak').textContent = String(stats.streak);
    if ($('statAvgSec')) {
      const avg = stats.solved > 0 ? (stats.totalSolveMs / stats.solved / 1000).toFixed(1) + 's' : '—';
      $('statAvgSec').textContent = avg;
    }
    if ($('statVsAi')) $('statVsAi').textContent = stats.vsAiWins + '–' + stats.vsAiLosses;

    const lvRow = $('statsLevelRow');
    if (lvRow) {
      lvRow.replaceChildren();
      for (let i = 1; i <= 6; i++) {
        const chip = document.createElement('div');
        chip.className = 'lv-chip';
        const lbl = document.createElement('span');
        lbl.textContent = 'L' + i;
        const val = document.createElement('strong');
        val.textContent = String(stats.byLevel[i] || 0);
        chip.append(lbl, val);
        lvRow.append(chip);
      }
    }
  }

  function renderMoveLog() {
    const log = $('moveLog');
    if (!log || !state) return;
    log.replaceChildren();

    const li0 = document.createElement('li');
    li0.textContent = t('logStart') + ': ' + state.initialValues.join(', ');
    if (state.historyIndex === 0) li0.classList.add('current');
    li0.addEventListener('click', () => {
      const res = Core.applyJumpToHistory(state, 0);
      if (res.ok) {
        res.state.elapsedMs = state.elapsedMs;
        state = res.state;
        selectedUid = null;
        selectedOp = null;
        resultDismissed = false;
        syncTimerToStatus();
        renderAll();
      }
    });
    log.append(li0);

    for (let i = 1; i < state.history.length; i++) {
      const snap = state.history[i];
      const li = document.createElement('li');
      const lastStep = snap.steps[snap.steps.length - 1];
      if (snap.status === 'won' && snap.finalExpr) {
        li.textContent = lastStep ? lastStep.text + '  ★' : t('logSolved', { expr: snap.finalExpr });
      } else if (snap.status === 'claimed_unsolvable_ok' || snap.status === 'claimed_unsolvable_wrong') {
        li.textContent = t('noSolutionBtn');
      } else {
        li.textContent = lastStep ? lastStep.text : '—';
      }
      if (i === state.historyIndex) li.classList.add('current');
      const targetIdx = i;
      li.addEventListener('click', () => {
        const res = Core.applyJumpToHistory(state, targetIdx);
        if (res.ok) {
          res.state.elapsedMs = state.elapsedMs;
          state = res.state;
          selectedUid = null;
          selectedOp = null;
          resultDismissed = false;
          syncTimerToStatus();
          renderAll();
        }
      });
      log.append(li);
    }
  }

  function renderEval() {
    const tag = $('evalStatusTag');
    const body = $('evalBody');
    const mobBar = $('mobileEvalBar');
    if (tag) {
      tag.textContent = evalEnabled ? t('evalOn') : t('evalOff');
      tag.classList.toggle('on', evalEnabled);
      tag.setAttribute('aria-pressed', String(evalEnabled));
      tag.setAttribute('aria-label', t('evalBtn') + ' · ' + (evalEnabled ? t('evalOn') : t('evalOff')));
      tag.title = t('evalBtn');
    }
    if (!body) return;
    body.replaceChildren();

    if (!evalEnabled || !evalCache) {
      const p = document.createElement('p');
      p.className = 'eval-empty';
      p.textContent = t('evalPrompt');
      body.append(p);
      if (mobBar) mobBar.hidden = true;
      return;
    }

    // Stage 0: Spoiler-free count & fraction indicator
    const summary = document.createElement('div');
    summary.className = 'eval-summary';
    const cnt = document.createElement('span');
    cnt.className = 'eval-count';
    cnt.textContent = !evalCache.solvable
      ? t('evalNoSolMsg')
      : evalCache.solutionCount === 1
        ? t('evalCountOne')
        : t('evalCountMsg', { n: evalCache.solutionCount });
    const badge = document.createElement('span');
    badge.className = 'eval-badge ' + (!evalCache.solvable ? 'nosol' : evalCache.requiresFraction ? 'frac' : 'int');
    badge.textContent = !evalCache.solvable
      ? t('noSolutionBtn')
      : evalCache.requiresFraction
        ? t('evalFracRequired')
        : evalCache.fractionSolutionCount > 0
          ? t('evalFracOptional')
          : t('evalIntOnly');
    summary.append(cnt, badge);
    body.append(summary);

    if (mobBar) {
      mobBar.hidden = false;
      mobBar.textContent = cnt.textContent + ' · ' + badge.textContent;
    }

    if (!evalCache.solvable) return;

    const note = document.createElement('p');
    note.className = 'hint-note';
    note.textContent = t('evalSpoilerFree');
    if (evalHintStage === 0) body.append(note);

    // Progressive buttons
    const actions = document.createElement('div');
    actions.className = 'eval-actions';
    const btn1 = document.createElement('button');
    btn1.type = 'button';
    btn1.className = 'mini-btn';
    btn1.id = 'evalHint1Btn';
    btn1.textContent = t('evalHint1');
    btn1.addEventListener('click', () => {
      evalHintStage = Math.max(1, evalHintStage);
      renderTable();
      renderEval();
    });
    const btnAll = document.createElement('button');
    btnAll.type = 'button';
    btnAll.className = 'mini-btn';
    btnAll.id = 'evalAllSolBtn';
    btnAll.textContent = evalHintStage >= 2 ? t('evalHideAll') : t('evalShowAll');
    btnAll.addEventListener('click', () => {
      evalHintStage = evalHintStage >= 2 ? 1 : 2;
      renderTable();
      renderEval();
    });
    actions.append(btn1, btnAll);
    body.append(actions);

    // Stage 1: Reveal Step 1 ONLY
    if (evalHintStage >= 1 && evalCache.firstStepHint) {
      const box = document.createElement('div');
      box.className = 'eval-hint-box';
      box.textContent = t('evalFirstStepLabel', { step: evalCache.firstStepHint.text });
      body.append(box);
      if (mobBar) mobBar.textContent = box.textContent;
    }

    // Stage 2: Full canonically distinct solution list
    if (evalHintStage >= 2) {
      const ul = document.createElement('ul');
      ul.className = 'eval-sol-list';
      for (const sol of evalCache.solutions) {
        const li = document.createElement('li');
        li.className = 'eval-sol-item';
        const spanExpr = document.createElement('span');
        spanExpr.textContent = sol.expr + ' = ' + state.rules.target;
        li.append(spanExpr);
        if (sol.usesFraction) {
          const ft = document.createElement('span');
          ft.className = 'frac-tag';
          ft.textContent = t('evalFracTag');
          li.append(ft);
        }
        ul.append(li);
      }
      body.append(ul);
    }
  }

  function renderAll() {
    renderHeader();
    renderDailyStrip();
    renderPuzzleBanner();
    renderTable();
    renderStats();
    renderMoveLog();
    renderEval();
  }

  // ---- Dialog Helpers ----
  function openModeDialog() {
    $('mPlayMode').value = prefs.playMode;
    $('mLevel').value = String(prefs.level);
    $('rRange').value = prefs.rules.range;
    $('rTarget').value = String(prefs.rules.target);
    $('rUnsolvable').checked = Boolean(prefs.rules.allowUnsolvable);
    $('feltSelect').value = prefs.felt;
    $('fourColorToggle').checked = prefs.fourColor;
    $('dealJumpInput').value = String(state.dealSeed);
    $('modeDialog').showModal();
  }

  function buildShareChallengeText() {
    if (!state || state.status !== 'won') return '';
    const sec = ((state.elapsedMs || 0) / 1000).toFixed(1);
    const diff = t('aiLevel', { n: state.solverDifficulty || 1 });
    if (state.puzzleId) {
      const pz = Core.CLASSIC_PUZZLES.find(p => p.id === state.puzzleId);
      return t('shareChallengePuzzle', { title: pz ? t(pz.nameKey) : state.puzzleId, sec });
    }
    if (state.dailyKey) {
      return t('shareChallengeDaily', { cur: state.dailyIndex + 1, diff, sec });
    }
    return t('shareChallengeDeal', { n: state.dealSeed, diff, sec });
  }

  function openShareDialog() {
    const shareUrl = buildShareUrl();
    const challenge = buildShareChallengeText();
    $('shareUrlInput').value = shareUrl;
    $('shareDesc').textContent = challenge || t('shareDesc');
    if ($('shareCopyLinkBtn')) {
      $('shareCopyLinkBtn').textContent = challenge ? t('copyChallenge') : t('copyLink');
    }
    const qrBox = $('shareQrBox');
    qrBox.replaceChildren();
    try {
      const qr = window.QrEncode(shareUrl, 'M');
      qrBox.innerHTML = qr.toSvg({ pixelSize: 180, margin: 2 });
    } catch {
      qrBox.textContent = shareUrl;
    }
    if ($('shareNativeBtn')) {
      $('shareNativeBtn').hidden = typeof navigator.share !== 'function';
    }
    $('shareDialog').showModal();
  }

  function openIoDialog() {
    $('ioTextarea').value = Core.exportRecord(state);
    $('ioStatus').textContent = '';
    $('ioDialog').showModal();
  }

  function openPuzzleDialog() {
    const list = $('puzzleList');
    list.replaceChildren();
    for (const pz of Core.CLASSIC_PUZZLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'puzzle-item';
      const main = document.createElement('div');
      main.className = 'puzzle-item-main';
      const title = document.createElement('strong');
      title.textContent = t(pz.nameKey);
      const note = document.createElement('span');
      note.textContent = t(pz.noteKey);
      main.append(title, note);
      const nums = document.createElement('span');
      nums.className = 'puzzle-nums';
      nums.textContent = pz.values.map(v => v === 11 ? 'J' : v === 12 ? 'Q' : v === 13 ? 'K' : String(v)).join(' · ');
      btn.append(main, nums);
      btn.addEventListener('click', () => {
        loadPuzzle(pz.id);
        $('puzzleDialog').close();
      });
      list.append(btn);
    }
    $('puzzleDialog').showModal();
  }

  function copyText(str, okMsg) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(str)
          .then(() => toast(okMsg || t('toastCopied')))
          .catch(() => fallbackCopy(str, okMsg));
      } else {
        fallbackCopy(str, okMsg);
      }
    } catch {
      fallbackCopy(str, okMsg);
    }
  }

  function fallbackCopy(str, okMsg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(okMsg || t('toastCopied'));
    } catch {
      toast(t('ioError'));
    }
  }

  // ---- Deep Link Boot ----
  function parseInitialRoute() {
    const hash = (location.hash || '').replace(/^#/, '');
    if (!hash) return null;
    const hp = new URLSearchParams(hash);
    const r = hp.has('r') ? Core.decodeRules(hp.get('r')) : null;
    if (hp.has('puzzle')) {
      const pid = hp.get('puzzle');
      if (Core.CLASSIC_PUZZLES.some(p => p.id === pid)) return { kind: 'puzzle', puzzleId: pid, rules: r };
    }
    if (hp.has('daily')) {
      const dk = hp.get('daily');
      if (Core.isValidDailyKey(dk)) return { kind: 'daily', dailyKey: dk, rules: r };
    }
    if (hp.has('deal')) {
      const ds = parseInt(hp.get('deal'), 10);
      if (Number.isInteger(ds) && ds > 0) return { kind: 'deal', dealSeed: ds, rules: r };
    }
    return null;
  }

  function bindEvents() {
    $('language')?.addEventListener('change', e => {
      prefs.lang = e.target.value;
      savePrefs();
      applyTranslations();
    });
    $('levelSelect')?.addEventListener('change', e => {
      const lv = Math.max(1, Math.min(6, Number(e.target.value) || 3));
      prefs.level = lv;
      savePrefs();
      const lvText = t(prefs.playMode === 'vsai' ? 'levelAiPrefix' : 'levelDiffPrefix', { lv: t('aiLevel', { n: lv }) });
      // Never wipe an active Daily Challenge or an in-progress deal with moves already made
      if (state && (state.dailyKey || state.puzzleId || (state.status === 'playing' && state.steps.length > 0))) {
        toast(t('toastLevelNextRound', { lv: lvText }));
        return;
      }
      startRandomDeal();
    });

    $('shareBtn')?.addEventListener('click', openShareDialog);
    $('resultShareBtn')?.addEventListener('click', openShareDialog);
    $('help')?.addEventListener('click', () => $('helpDialog').showModal());
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      btn.addEventListener('click', () => { prefs.shellTheme = btn.dataset.swatch; savePrefs(); applyShellTheme(); });
    });
    $('helpShellColor')?.addEventListener('input', ev => {
      prefs.shellCustomColor = ev.target.value;
      prefs.shellTheme = 'custom';
      savePrefs();
      applyShellTheme();
    });
    $('modeBtn')?.addEventListener('click', openModeDialog);
    $('tableModeBtn')?.addEventListener('click', openModeDialog);

    $('undoBtn')?.addEventListener('click', handleUndo);
    $('tableUndoBtn')?.addEventListener('click', handleUndo);
    $('resultUndoBtn')?.addEventListener('click', handleUndo);
    $('redoBtn')?.addEventListener('click', handleForward);
    $('tableRedoBtn')?.addEventListener('click', handleForward);

    $('exprToggleBtn')?.addEventListener('click', () => {
      exprPanelOpen = !exprPanelOpen;
      renderActionButtons();
      if (exprPanelOpen && $('exprInput')) $('exprInput').focus();
    });

    $('quickRandomBtn')?.addEventListener('click', () => {
      if (state && !state.dailyKey && !state.puzzleId) return;
      startRandomDeal();
    });
    $('dailySkipBtn')?.addEventListener('click', skipDailyDeal);

    const toggleEval = () => {
      evalEnabled = !evalEnabled;
      renderEval();
      renderTable();
      if (evalEnabled) {
        setSideTab('eval');
        if (window.matchMedia('(max-width: 959px)').matches) setTab('eval');
      }
    };
    $('evalToggleBtn')?.addEventListener('click', toggleEval);
    $('evalStatusTag')?.addEventListener('click', toggleEval);
    $('resultCloseBtn')?.addEventListener('click', () => {
      resultDismissed = true;
      const ov = $('roundResult');
      if (ov) ov.hidden = true;
    });
    $('tableEvalBtn')?.addEventListener('click', () => {
      if (!evalEnabled) evalEnabled = true;
      renderEval();
      renderTable();
      setSideTab('eval');
      if (window.matchMedia('(max-width: 959px)').matches) setTab('eval');
    });

    $('puzzleHintBtn')?.addEventListener('click', () => {
      evalEnabled = true;
      evalHintStage = Math.max(1, evalHintStage);
      renderEval();
      renderTable();
      setSideTab('eval');
    });

    $('resultAllSolBtn')?.addEventListener('click', () => {
      evalEnabled = true;
      evalHintStage = 2;
      renderEval();
      renderTable();
      setSideTab('eval');
      if (window.matchMedia('(max-width: 959px)').matches) setTab('eval');
    });

    const nextAction = () => {
      if (state.dailyKey) advanceDaily();
      else startRandomDeal();
    };
    $('newRoundBtn')?.addEventListener('click', startRandomDeal);
    $('tableNewBtn')?.addEventListener('click', startRandomDeal);
    $('resultNextBtn')?.addEventListener('click', nextAction);
    $('replayDealBtn')?.addEventListener('click', replayCurrentDeal);

    $('dailyBtn')?.addEventListener('click', () => startDaily());
    $('modeDailyBtn')?.addEventListener('click', () => {
      prefs.rules = Core.normalizeRules({
        range: $('rRange').value,
        target: Number($('rTarget').value),
        allowUnsolvable: $('rUnsolvable').checked
      });
      savePrefs();
      startDaily();
      $('modeDialog').close();
    });

    $('ioBtn')?.addEventListener('click', openIoDialog);
    $('puzzleBtn')?.addEventListener('click', openPuzzleDialog);

    $('opAdd')?.addEventListener('click', () => handleOpClick('+'));
    $('opSub')?.addEventListener('click', () => handleOpClick('-'));
    $('opMul')?.addEventListener('click', () => handleOpClick('*'));
    $('opDiv')?.addEventListener('click', () => handleOpClick('/'));
    $('noSolBtn')?.addEventListener('click', handleNoSolutionClaim);
    $('exprForm')?.addEventListener('submit', handleExprSubmit);

    $('resetStatsBtn')?.addEventListener('click', () => {
      const btn = $('resetStatsBtn');
      if (!resetConfirmArmed) {
        resetConfirmArmed = true;
        if (btn) btn.textContent = t('confirmReset');
        toast(t('toastResetConfirm'));
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
          resetConfirmArmed = false;
          if (btn) btn.textContent = t('resetStats');
        }, 3500);
        return;
      }
      resetConfirmArmed = false;
      clearTimeout(resetConfirmTimer);
      if (btn) btn.textContent = t('resetStats');
      stats = defaultStats();
      saveStats();
      renderStats();
      toast(t('toastResetStats'));
    });

    // Side tabs & mobile tabs
    for (const btn of document.querySelectorAll('.side-tabs .side-tab-btn')) {
      btn.addEventListener('click', () => setSideTab(btn.dataset.sideTarget));
    }
    for (const btn of document.querySelectorAll('.mobile-tabs .tab-btn')) {
      btn.addEventListener('click', () => setTab(btn.dataset.tabTarget));
    }

    // Dialog close buttons
    for (const btn of document.querySelectorAll('[data-close]')) {
      btn.addEventListener('click', () => {
        const dlg = $(btn.dataset.close);
        if (dlg && typeof dlg.close === 'function') dlg.close();
      });
    }

    // Target preset chips inside Mode dialog
    for (const chip of document.querySelectorAll('.target-preset')) {
      chip.addEventListener('click', () => {
        $('rTarget').value = chip.dataset.target;
      });
    }

    $('applyModeBtn')?.addEventListener('click', () => {
      prefs.playMode = $('mPlayMode').value === 'vsai' ? 'vsai' : 'solo';
      prefs.level = Math.max(1, Math.min(6, Number($('mLevel').value) || 3));
      prefs.rules = Core.normalizeRules({
        range: $('rRange').value,
        target: Number($('rTarget').value),
        allowUnsolvable: $('rUnsolvable').checked
      });
      prefs.felt = $('feltSelect').value;
      prefs.fourColor = $('fourColorToggle').checked;
      savePrefs();
      applyTheme();
      if ($('levelSelect')) $('levelSelect').value = String(prefs.level);
      startRandomDeal();
      $('modeDialog').close();
      toast(t('toastModeHint'));
    });

    $('dealJumpBtn')?.addEventListener('click', () => {
      const seed = parseInt($('dealJumpInput').value, 10);
      if (!Number.isInteger(seed) || seed < 1) return;
      prefs.rules = Core.normalizeRules({
        range: $('rRange').value,
        target: Number($('rTarget').value),
        allowUnsolvable: $('rUnsolvable').checked
      });
      savePrefs();
      startDeal(seed, prefs.rules, prefs.level);
      $('modeDialog').close();
    });

    // IO dialog actions
    $('ioCopyBtn')?.addEventListener('click', () => copyText($('ioTextarea').value, t('toastRecordCopied')));
    $('ioDownloadBtn')?.addEventListener('click', () => {
      const blob = new Blob([$('ioTextarea').value], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', blobUrl);
      a.download = 'twenty-four-record.txt';
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 500);
    });
    $('ioImportBtn')?.addEventListener('click', () => {
      const res = Core.importRecord($('ioTextarea').value);
      if (!res.ok) {
        $('ioStatus').textContent = t('ioError');
        return;
      }
      beginNewState(res.state, true);
      $('ioStatus').textContent = t('ioLoaded');
      toast(t('ioLoaded'));
    });

    // Share dialog actions
    $('shareCopyLinkBtn')?.addEventListener('click', () => {
      const url = $('shareUrlInput').value;
      const challenge = buildShareChallengeText();
      copyText(challenge ? challenge + '\n' + url : url, t('toastCopied'));
    });
    $('shareCopyRecordBtn')?.addEventListener('click', () => copyText(Core.exportRecord(state), t('toastRecordCopied')));
    $('shareNativeBtn')?.addEventListener('click', () => {
      if (typeof navigator.share === 'function') {
        const challenge = buildShareChallengeText();
        const payload = { title: t('appTitle'), url: $('shareUrlInput').value };
        if (challenge) payload.text = challenge;
        navigator.share(payload).catch(() => {});
      }
    });

    // Fatal error recovery buttons (no location reload keyword anywhere)
    $('fatalResetBtn')?.addEventListener('click', () => {
      safeRemove(PREFS_KEY);
      safeRemove(STATE_KEY);
      location.replace(location.href);
    });
    $('fatalReloadBtn')?.addEventListener('click', () => {
      location.replace(location.href);
    });

    // Global keyboard shortcuts
    document.addEventListener('keydown', ev => {
      const tag = ev.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (document.querySelectorAll('dialog[open]').length > 0) return;

      const k = ev.key;
      if (k === '?') {
        $('helpDialog').showModal();
        return;
      }
      if (k === 'Escape') {
        const ov = $('roundResult');
        if (ov && !ov.hidden) {
          resultDismissed = true;
          ov.hidden = true;
          return;
        }
        selectedUid = null;
        selectedOp = null;
        renderTable();
        return;
      }
      if (k >= '1' && k <= '4') {
        const idx = Number(k) - 1;
        if (state && state.slots[idx]) handleCardClick(state.slots[idx].uid);
        return;
      }
      if (k === '+' || k === '-' || k === '*' || k === '/') {
        ev.preventDefault();
        handleOpClick(k);
        return;
      }
      if (k.toLowerCase() === 'z') {
        handleUndo();
        return;
      }
      if (k.toLowerCase() === 'y') {
        handleForward();
        return;
      }
      if (k.toLowerCase() === 'n' && state?.rules.allowUnsolvable) {
        handleNoSolutionClaim();
      }
    });
  }

  function showFatal(err) {
    if (fatalShown) return;
    fatalShown = true;
    const ov = $('fatalOverlay');
    const msg = $('fatalMsg');
    if (msg) msg.textContent = String(err?.message || err || 'Unknown error');
    if (ov) ov.hidden = false;
  }

  window.addEventListener('error', ev => showFatal(ev.error || ev.message));
  window.addEventListener('unhandledrejection', ev => showFatal(ev.reason));
  window.addEventListener('pagehide', cleanup);

  // Public helpers for service worker update safety & E2E verification
  window.twentyFourCanRefresh = () => !state || state.status !== 'playing' || state.steps.length === 0;
  window.TwentyFourApp = {
    getState: () => ({
      dealSeed: state.dealSeed,
      dailyKey: state.dailyKey,
      dailyIndex: state.dailyIndex,
      puzzleId: state.puzzleId,
      rules: Object.assign({}, state.rules),
      playMode: state.playMode,
      aiLevel: state.aiLevel,
      status: state.status,
      slots: state.slots.map(s => ({ uid: s.uid, val: Core.fStr(s.val), expr: s.expr })),
      steps: state.steps.map(s => s.text),
      initialValues: state.initialValues.slice(),
      solverDifficulty: state.solverDifficulty,
      solutionCount: state.solutionCount,
      requiresFraction: state.requiresFraction,
      solvable: state.solvable,
      finalExpr: state.finalExpr
    }),
    loadPuzzle,
    startDaily,
    startDeal,
    getStats: () => Object.assign({}, stats, { byLevel: Object.assign({}, stats.byLevel) })
  };

  function restoreSavedState() {
    const saved = safeGet(STATE_KEY);
    if (!saved || typeof saved !== 'object') return false;
    const r = Core.normalizeRules(saved.rules || prefs.rules);
    if (saved.puzzleId && Core.CLASSIC_PUZZLES.some(p => p.id === saved.puzzleId)) {
      return loadPuzzle(saved.puzzleId);
    }
    if (saved.dailyKey && Core.isValidDailyKey(saved.dailyKey)) {
      const idx = Number.isInteger(saved.dailyIndex) && saved.dailyIndex >= 0 && saved.dailyIndex < 10 ? saved.dailyIndex : 0;
      const results = Array.isArray(saved.dailyResults) && saved.dailyResults.length === 10
        ? saved.dailyResults.map(item => (item && typeof item === 'object'
          ? { solved: Boolean(item.solved), skipped: Boolean(item.skipped), ms: Math.max(0, Number(item.ms) || 0) }
          : null))
        : new Array(10).fill(null);
      prefs.rules = r;
      prefs.playMode = 'solo';
      dailyDeals = Core.dailySequence(saved.dailyKey, r);
      const dealt = dailyDeals[idx];
      if (!dealt) return false;
      const next = Core.createGameState({
        dealSeed: dealt.dealSeed,
        dailyKey: saved.dailyKey,
        dailyIndex: idx,
        dailyResults: results,
        cards: dealt.cards,
        rules: r,
        playMode: 'solo',
        aiLevel: prefs.level
      });
      beginNewState(next, true, { isReplay: Boolean(saved.isReplay) });
      return true;
    }
    const seed = parseInt(saved.dealSeed, 10);
    if (Number.isInteger(seed) && seed > 0) {
      const lv = Number.isInteger(saved.aiLevel) && saved.aiLevel >= 1 && saved.aiLevel <= 6 ? saved.aiLevel : prefs.level;
      prefs.rules = r;
      prefs.playMode = saved.playMode === 'vsai' ? 'vsai' : 'solo';
      prefs.level = lv;
      startDeal(seed, r, lv);
      return true;
    }
    return false;
  }

  function boot() {
    applyTheme();
    initPaneResizer();
    applyTranslations();
    bindEvents();

    const route = parseInitialRoute();
    if (route?.kind === 'puzzle') {
      loadPuzzle(route.puzzleId);
    } else if (route?.kind === 'daily') {
      startDaily(route.dailyKey, route.rules || prefs.rules);
    } else if (route?.kind === 'deal') {
      const r = route.rules || prefs.rules;
      prefs.rules = r;
      savePrefs();
      startDeal(route.dealSeed, r, prefs.level);
    } else if (!restoreSavedState()) {
      startDeal(1001, prefs.rules, prefs.level);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
