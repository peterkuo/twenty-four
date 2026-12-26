/*
 * 24 Point Card Game (twenty-four) — Pure Rules & Exact Rational Solver Core.
 * Zero DOM dependencies. Zero floating-point error (exact reduced num/den).
 * MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const DEFAULT_RULES = Object.freeze({
    range: '10',
    target: 24,
    allowUnsolvable: false
  });

  const OPS = Object.freeze(['+', '-', '*', '/']);
  const OP_SYMBOL = Object.freeze({ '+': '+', '-': '−', '*': '×', '/': '÷' });
  const FACE_TEXT = Object.freeze(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
  const SUIT_CODE = Object.freeze(['C', 'D', 'H', 'S']);

  // ---- Exact Rational Arithmetic (reduced integers, d > 0, never -0) ----
  function gcd(a, b) {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (y !== 0) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x === 0 ? 1 : x;
  }

  function frac(n, d) {
    if (typeof n !== 'number' || !Number.isSafeInteger(n)) return null;
    const rd = d === undefined ? 1 : d;
    if (typeof rd !== 'number' || !Number.isSafeInteger(rd) || rd === 0) return null;
    if (n === 0) return { n: 0, d: 1 };
    const sign = rd < 0 ? -1 : 1;
    const sn = n * sign;
    const sd = rd * sign;
    const g = gcd(sn, sd);
    const fn = sn / g;
    return { n: fn === 0 ? 0 : fn, d: sd / g };
  }

  function fAdd(a, b) { return frac(a.n * b.d + b.n * a.d, a.d * b.d); }
  function fSub(a, b) { return frac(a.n * b.d - b.n * a.d, a.d * b.d); }
  function fMul(a, b) { return frac(a.n * b.n, a.d * b.d); }
  function fDiv(a, b) { return b.n === 0 ? null : frac(a.n * b.d, a.d * b.n); }

  function fOp(a, b, op) {
    if (op === '+') return fAdd(a, b);
    if (op === '-') return fSub(a, b);
    if (op === '*') return fMul(a, b);
    if (op === '/') return fDiv(a, b);
    return null;
  }

  function fEq(a, b) { return Boolean(a && b && a.n === b.n && a.d === b.d); }
  function fIsInt(a) { return Boolean(a && a.d === 1); }
  function fStr(a) {
    if (!a) return '?';
    if (a.n === 0) return '0';
    return a.d === 1 ? String(a.n) : a.n + '/' + a.d;
  }
  function fClone(a) { return { n: a.n === 0 ? 0 : a.n, d: a.d }; }

  // ---- Card helpers (compatible with shared poker-cards.js ID 0..51) ----
  function suitOf(id) { return (id / 13) | 0; }
  function faceOf(id) { return id % 13; }
  function cardCode(id) {
    if (!Number.isInteger(id) || id < 0 || id > 51) return '??';
    return SUIT_CODE[suitOf(id)] + FACE_TEXT[faceOf(id)];
  }
  function parseCard(str) {
    if (typeof str !== 'string') return -1;
    const s = str.trim().toUpperCase();
    if (s.length < 2) return -1;
    const sc = SUIT_CODE.indexOf(s[0]);
    if (sc === -1) return -1;
    const fc = FACE_TEXT.indexOf(s.slice(1));
    return fc === -1 ? -1 : sc * 13 + fc;
  }

  function normalizeRules(input) {
    const srcObj = input && typeof input === 'object' ? input : {};
    const range = srcObj.range === '13' || srcObj.range === 'jqk1' ? srcObj.range : '10';
    const tIn = srcObj.target;
    const rawTarget = (typeof tIn === 'boolean' || tIn === null || tIn === '') ? NaN : Number(tIn);
    const target = Number.isInteger(rawTarget) && rawTarget >= 1 && rawTarget <= 99 ? rawTarget : 24;
    const allowUnsolvable = Boolean(srcObj.allowUnsolvable);
    return { range, target, allowUnsolvable };
  }

  function rulesEqual(a, b) {
    const ra = normalizeRules(a);
    const rb = normalizeRules(b);
    return ra.range === rb.range && ra.target === rb.target && ra.allowUnsolvable === rb.allowUnsolvable;
  }

  function encodeRules(input) {
    const r = normalizeRules(input);
    const rt = r.range === 'jqk1' ? '1' : r.range;
    return rt + '.' + r.target + '.' + (r.allowUnsolvable ? '1' : '0');
  }

  function decodeRules(str) {
    if (typeof str !== 'string' || !str.trim()) return normalizeRules(DEFAULT_RULES);
    const parts = str.trim().split('.');
    const range = parts[0] === '13' ? '13' : parts[0] === '1' || parts[0] === 'jqk1' ? 'jqk1' : '10';
    const target = parts[1] ? Number(parts[1]) : 24;
    const allowUnsolvable = parts[2] === '1';
    return normalizeRules({ range, target, allowUnsolvable });
  }

  function cardValue(cardId, rules) {
    const f = faceOf(cardId);
    const r = normalizeRules(rules);
    if (f >= 10 && r.range === 'jqk1') return 1;
    return f + 1;
  }

  function deckForRules(rules) {
    const r = normalizeRules(rules);
    const deck = [];
    for (let s = 0; s < 4; s++) {
      const maxFace = r.range === '10' ? 9 : 12;
      for (let f = 0; f <= maxFace; f++) deck.push(s * 13 + f);
    }
    return deck;
  }

  // ---- Deterministic PRNG (mulberry32) ----
  function makeRng(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function dealCardsFromSeed(seed, rules) {
    const deck = deckForRules(rules);
    const rng = makeRng(seed);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    return deck.slice(0, 4);
  }

  function valuesToCards(values, seed) {
    // Assign distinct real suits so duplicate ranks (e.g. 3,3,8,8) are valid distinct deck cards
    const used = new Set();
    const rng = makeRng((seed || 24) * 2654435761);
    const startSuit = Math.floor(rng() * 4);
    return values.map(v => {
      const face = Math.max(0, Math.min(12, (v | 0) - 1));
      for (let k = 0; k < 4; k++) {
        const id = ((startSuit + k) % 4) * 13 + face;
        if (!used.has(id)) {
          used.add(id);
          return id;
        }
      }
      return face;
    });
  }

  // ---- Canonical Expression Formatting & Deduplication ----
  function precOf(op) {
    return op === '+' || op === '-' ? 1 : 2;
  }

  function formatExpr(node, ascii) {
    if (node.kind === 'num') return String(node.cardVal);
    const p = precOf(node.op);
    const sym = ascii ? node.op : OP_SYMBOL[node.op];
    let leftStr = formatExpr(node.left, ascii);
    let rightStr = formatExpr(node.right, ascii);
    if (node.left.kind === 'op' && precOf(node.left.op) < p) {
      leftStr = '(' + leftStr + ')';
    }
    if (node.right.kind === 'op') {
      const rp = precOf(node.right.op);
      if (rp < p || (rp === p && (node.op === '-' || node.op === '/'))) {
        rightStr = '(' + rightStr + ')';
      }
    }
    return leftStr + (ascii ? sym : ' ' + sym + ' ') + rightStr;
  }

  function collectAdd(node, sign, pos, neg) {
    if (node.kind === 'op' && node.op === '+') {
      collectAdd(node.left, sign, pos, neg);
      collectAdd(node.right, sign, pos, neg);
    } else if (node.kind === 'op' && node.op === '-') {
      collectAdd(node.left, sign, pos, neg);
      collectAdd(node.right, -sign, pos, neg);
    } else {
      const k = canonicalKey(node);
      if (sign > 0) pos.push(k);
      else neg.push(k);
    }
  }

  function collectMul(node, exp, num, den) {
    if (node.kind === 'op' && node.op === '*') {
      collectMul(node.left, exp, num, den);
      collectMul(node.right, exp, num, den);
    } else if (node.kind === 'op' && node.op === '/') {
      collectMul(node.left, exp, num, den);
      collectMul(node.right, -exp, num, den);
    } else {
      const k = canonicalKey(node);
      // Treat multiplying or dividing by literal card 1 as the same canonical equivalence
      if (k === 'L(1)') {
        num.push(k);
      } else if (exp > 0) {
        num.push(k);
      } else {
        den.push(k);
      }
    }
  }

  function canonicalKey(node) {
    if (node.kind === 'num') return 'L(' + node.cardVal + ')';
    if (node.op === '+' || node.op === '-') {
      const pos = [];
      const neg = [];
      collectAdd(node, 1, pos, neg);
      pos.sort();
      neg.sort();
      return 'A(' + pos.join(',') + '|' + neg.join(',') + ')';
    }
    const num = [];
    const den = [];
    collectMul(node, 1, num, den);
    num.sort();
    den.sort();
    return 'M(' + num.join(',') + '|' + den.join(',') + ')';
  }

  function nodeUsesFraction(node) {
    if (node.kind === 'num') return false;
    if (!fIsInt(node.val)) return true;
    return nodeUsesFraction(node.left) || nodeUsesFraction(node.right);
  }

  function parenDepth(node) {
    if (node.kind === 'num') return 0;
    const p = precOf(node.op);
    const ld = parenDepth(node.left) + (node.left.kind === 'op' && precOf(node.left.op) < p ? 1 : 0);
    const rp = node.right.kind === 'op' ? precOf(node.right.op) : 9;
    const needR = node.right.kind === 'op' && (rp < p || (rp === p && (node.op === '-' || node.op === '/')));
    const rd = parenDepth(node.right) + (needR ? 1 : 0);
    return Math.max(ld, rd);
  }

  function extractSteps(node, out) {
    if (node.kind === 'num') return;
    extractSteps(node.left, out);
    extractSteps(node.right, out);
    const aStr = fStr(node.left.val);
    const bStr = fStr(node.right.val);
    const rStr = fStr(node.val);
    out.push({
      op: node.op,
      aStr,
      bStr,
      rStr,
      aIsLeaf: node.left.kind === 'num',
      bIsLeaf: node.right.kind === 'num',
      isFrac: !fIsInt(node.val),
      text: aStr + ' ' + OP_SYMBOL[node.op] + ' ' + bStr + ' = ' + rStr
    });
  }

  function classifyDifficulty(values, info) {
    const maxVal = Math.max.apply(null, values);
    const hasFace = maxVal >= 11;
    if (!info.solvable) return hasFace ? 6 : 5;
    if (info.requiresFraction) return hasFace ? 6 : 5;
    if (hasFace && info.solutionCount <= 2) return 6;
    if (info.integerSolutionCount === 1) return hasFace ? 6 : 4;
    if (info.integerSolutionCount >= 2 && info.integerSolutionCount <= 3) return hasFace ? 4 : 3;
    if (info.integerSolutionCount >= 4 && info.integerSolutionCount <= 9) return hasFace ? 3 : 2;
    return hasFace ? 2 : 1;
  }

  // ---- Exact All-Solutions Solver ----
  const _solveCache = new Map();

  function solve24(values, target, opts) {
    const t = target === undefined ? 24 : target;
    const tFrac = frac(t, 1);
    if (!Array.isArray(values) || values.length < 1 || !tFrac) {
      return { solvable: false, solutionCount: 0, integerSolutionCount: 0, fractionSolutionCount: 0, requiresFraction: false, difficulty: 5, solutions: [] };
    }
    const sortedVals = values.slice().sort((a, b) => a - b);
    const cacheKey = sortedVals.join(',') + '|' + t;
    const useCache = !(opts && opts.noCache);
    if (useCache && _solveCache.has(cacheKey)) {
      return _solveCache.get(cacheKey);
    }

    const found = new Map();
    const initial = sortedVals.map((v, i) => ({
      kind: 'num',
      cardVal: v,
      val: frac(v, 1),
      origIdx: i
    }));

    function dfs(nodes) {
      if (nodes.length === 1) {
        if (fEq(nodes[0].val, tFrac)) {
          const rootNode = nodes[0];
          const key = canonicalKey(rootNode);
          const usesFraction = nodeUsesFraction(rootNode);
          const existing = found.get(key);
          const depth = existing && !existing.usesFraction && usesFraction ? 99 : parenDepth(rootNode);
          const shouldStore = !existing || (existing.usesFraction && !usesFraction) ||
            (existing.usesFraction === usesFraction && depth < existing.parenDepth);
          if (shouldStore) {
            const steps = [];
            extractSteps(rootNode, steps);
            const firstStep = steps[0] || null;
            const expr = formatExpr(rootNode, false);
            const asciiExpr = formatExpr(rootNode, true);
            found.set(key, {
              key,
              expr,
              asciiExpr,
              usesFraction,
              hasNestedParens: depth >= 2,
              parenDepth: depth,
              firstStep,
              steps
            });
          }
        }
        return;
      }
      const len = nodes.length;
      for (let i = 0; i < len; i++) {
        for (let j = i + 1; j < len; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const rest = [];
          for (let k = 0; k < len; k++) {
            if (k !== i && k !== j) rest.push(nodes[k]);
          }
          // Commutative + and *
          const addVal = fAdd(a.val, b.val);
          if (addVal) {
            rest.push({ kind: 'op', op: '+', left: a, right: b, val: addVal });
            dfs(rest);
            rest.pop();
          }
          const mulVal = fMul(a.val, b.val);
          if (mulVal) {
            rest.push({ kind: 'op', op: '*', left: a, right: b, val: mulVal });
            dfs(rest);
            rest.pop();
          }
          // Non-commutative - and / (both orders)
          const subAB = fSub(a.val, b.val);
          if (subAB) {
            rest.push({ kind: 'op', op: '-', left: a, right: b, val: subAB });
            dfs(rest);
            rest.pop();
          }
          if (!fEq(a.val, b.val)) {
            const subBA = fSub(b.val, a.val);
            if (subBA) {
              rest.push({ kind: 'op', op: '-', left: b, right: a, val: subBA });
              dfs(rest);
              rest.pop();
            }
          }
          if (b.val.n !== 0) {
            const divAB = fDiv(a.val, b.val);
            if (divAB) {
              rest.push({ kind: 'op', op: '/', left: a, right: b, val: divAB });
              dfs(rest);
              rest.pop();
            }
          }
          if (a.val.n !== 0 && !fEq(a.val, b.val)) {
            const divBA = fDiv(b.val, a.val);
            if (divBA) {
              rest.push({ kind: 'op', op: '/', left: b, right: a, val: divBA });
              dfs(rest);
              rest.pop();
            }
          }
        }
      }
    }

    dfs(initial);

    const solutions = Array.from(found.values());
    solutions.sort((a, b) => {
      if (a.usesFraction !== b.usesFraction) return a.usesFraction ? 1 : -1;
      if (a.parenDepth !== b.parenDepth) return a.parenDepth - b.parenDepth;
      if (a.expr.length !== b.expr.length) return a.expr.length - b.expr.length;
      return a.expr.localeCompare(b.expr);
    });

    let intCnt = 0;
    let fracCnt = 0;
    for (const s of solutions) {
      if (s.usesFraction) fracCnt++;
      else intCnt++;
    }
    const result = {
      solvable: solutions.length > 0,
      solutionCount: solutions.length,
      integerSolutionCount: intCnt,
      fractionSolutionCount: fracCnt,
      requiresFraction: solutions.length > 0 && intCnt === 0,
      difficulty: 1,
      solutions
    };
    result.difficulty = classifyDifficulty(sortedVals, result);

    if (useCache) {
      if (_solveCache.size > 2000) _solveCache.clear();
      _solveCache.set(cacheKey, result);
    }
    return result;
  }

  // ---- Safe Recursive-Descent Exact Rational Expression Parser (zero eval) ----
  function tokenizeExpr(raw, rules) {
    const r = normalizeRules(rules);
    const cleaned = String(raw || '')
      .replaceAll('×', '*')
      .replaceAll('÷', '/')
      .replaceAll('−', '-')
      .replaceAll('–', '-')
      .replaceAll('（', '(')
      .replaceAll('）', ')')
      .replaceAll(' ', '')
      .replaceAll('\t', '');
    if (!cleaned) return { ok: false, error: 'empty' };

    const tokens = [];
    let i = 0;
    while (i < cleaned.length) {
      const ch = cleaned[i];
      if (ch >= '0' && ch <= '9') {
        let j = i;
        while (j < cleaned.length && cleaned[j] >= '0' && cleaned[j] <= '9') j++;
        const n = Number(cleaned.slice(i, j));
        if (!Number.isInteger(n) || n < 0 || n > 99) return { ok: false, error: 'bad_number' };
        tokens.push({ type: 'num', val: n });
        i = j;
      } else if (ch === 'A' || ch === 'a') {
        tokens.push({ type: 'num', val: 1 });
        i++;
      } else if (ch === 'J' || ch === 'j') {
        tokens.push({ type: 'num', val: r.range === 'jqk1' ? 1 : 11 });
        i++;
      } else if (ch === 'Q' || ch === 'q') {
        tokens.push({ type: 'num', val: r.range === 'jqk1' ? 1 : 12 });
        i++;
      } else if (ch === 'K' || ch === 'k') {
        tokens.push({ type: 'num', val: r.range === 'jqk1' ? 1 : 13 });
        i++;
      } else if (ch === 'x' || ch === 'X' || ch === '*') {
        tokens.push({ type: 'op', op: '*' });
        i++;
      } else if (ch === '+' || ch === '-' || ch === '/') {
        tokens.push({ type: 'op', op: ch });
        i++;
      } else if (ch === '(' || ch === ')') {
        tokens.push({ type: ch });
        i++;
      } else {
        return { ok: false, error: 'bad_char' };
      }
    }
    return { ok: true, tokens };
  }

  function evaluateExpression(raw, cardValues, rules) {
    const r = normalizeRules(rules);
    const lex = tokenizeExpr(raw, r);
    if (!lex.ok) return { ok: false, error: lex.error };
    const tokens = lex.tokens;
    let pos = 0;
    const used = [];
    const steps = [];

    function parseExpr() {
      let node = parseTerm();
      if (!node) return null;
      while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].op === '+' || tokens[pos].op === '-')) {
        const op = tokens[pos++].op;
        const right = parseTerm();
        if (!right) return null;
        if (node.divZero || right.divZero) return { divZero: true };
        const val = fOp(node.val, right.val, op);
        if (!val) return { divZero: true };
        const st = { op, aStr: fStr(node.val), bStr: fStr(right.val), rStr: fStr(val), text: fStr(node.val) + ' ' + OP_SYMBOL[op] + ' ' + fStr(right.val) + ' = ' + fStr(val) };
        steps.push(st);
        node = { kind: 'op', op, left: node, right, val };
      }
      return node;
    }

    function parseTerm() {
      let node = parseFactor();
      if (!node) return null;
      while (pos < tokens.length && tokens[pos].type === 'op' && (tokens[pos].op === '*' || tokens[pos].op === '/')) {
        const op = tokens[pos++].op;
        const right = parseFactor();
        if (!right) return null;
        if (node.divZero || right.divZero) return { divZero: true };
        const val = fOp(node.val, right.val, op);
        if (!val) return { divZero: true };
        const st = { op, aStr: fStr(node.val), bStr: fStr(right.val), rStr: fStr(val), text: fStr(node.val) + ' ' + OP_SYMBOL[op] + ' ' + fStr(right.val) + ' = ' + fStr(val) };
        steps.push(st);
        node = { kind: 'op', op, left: node, right, val };
      }
      return node;
    }

    function parseFactor() {
      if (pos >= tokens.length) return null;
      const tok = tokens[pos];
      if (tok.type === 'num') {
        pos++;
        used.push(tok.val);
        return { kind: 'num', cardVal: tok.val, val: frac(tok.val, 1) };
      }
      if (tok.type === '(') {
        pos++;
        const inner = parseExpr();
        if (!inner) return null;
        if (pos >= tokens.length || tokens[pos].type !== ')') return null;
        pos++;
        return inner;
      }
      return null;
    }

    const tree = parseExpr();
    if (!tree) return { ok: false, error: 'syntax' };
    if (tree.divZero) return { ok: false, error: 'div_zero' };
    if (pos !== tokens.length) return { ok: false, error: 'syntax' };

    const expected = cardValues.slice().sort((a, b) => a - b);
    const actual = used.slice().sort((a, b) => a - b);
    if (expected.length !== actual.length || expected.some((v, idx) => v !== actual[idx])) {
      return { ok: false, error: 'cards_mismatch', usedNumbers: used };
    }

    const tFrac = frac(r.target, 1);
    return {
      ok: true,
      value: tree.val,
      valueStr: fStr(tree.val),
      matchedTarget: fEq(tree.val, tFrac),
      usedNumbers: used,
      steps,
      normalizedExpr: formatExpr(tree, false)
    };
  }

  // ---- 10 Hall-of-Fame Legendary Classic Puzzles (verified unique multisets) ----
  const CLASSIC_PUZZLES = Object.freeze([
    { id: 'pz01-3388', values: [3, 3, 8, 8], cards: [2, 15, 33, 46], range: '10', target: 24, nameKey: 'pzName1', noteKey: 'pzNote1' },
    { id: 'pz02-1346', values: [1, 3, 4, 6], cards: [0, 15, 29, 44], range: '10', target: 24, nameKey: 'pzName2', noteKey: 'pzNote2' },
    { id: 'pz03-1555', values: [1, 5, 5, 5], cards: [39, 4, 17, 30], range: '10', target: 24, nameKey: 'pzName3', noteKey: 'pzNote3' },
    { id: 'pz04-3377', values: [3, 3, 7, 7], cards: [28, 41, 6, 19], range: '10', target: 24, nameKey: 'pzName4', noteKey: 'pzNote4' },
    { id: 'pz05-4477', values: [4, 4, 7, 7], cards: [3, 16, 32, 45], range: '10', target: 24, nameKey: 'pzName5', noteKey: 'pzNote5' },
    { id: 'pz06-1456', values: [1, 4, 5, 6], cards: [26, 16, 4, 44], range: '10', target: 24, nameKey: 'pzName6', noteKey: 'pzNote6' },
    { id: 'pz07-441010', values: [4, 4, 10, 10], cards: [16, 42, 9, 35], range: '10', target: 24, nameKey: 'pzName7', noteKey: 'pzNote7' },
    { id: 'pz08-23512', values: [2, 3, 5, 12], cards: [1, 15, 30, 50], range: '13', target: 24, nameKey: 'pzName8', noteKey: 'pzNote8' },
    { id: 'pz09-2789', values: [2, 7, 8, 9], cards: [27, 6, 20, 47], range: '10', target: 24, nameKey: 'pzName9', noteKey: 'pzNote9' },
    { id: 'pz10-1668', values: [1, 6, 6, 8], cards: [13, 5, 31, 46], range: '10', target: 24, nameKey: 'pzName10', noteKey: 'pzNote10' }
  ]);

  // ALL 10 exact fraction-required puzzles in 1-10 + ALL 6 exact fraction-required J/Q/K masterpieces in 1-13
  const FRACTION_POOL_10 = Object.freeze([
    [1, 3, 4, 6], [1, 4, 5, 6], [1, 5, 5, 5], [1, 6, 6, 8], [2, 4, 10, 10],
    [2, 5, 5, 10], [2, 7, 7, 10], [3, 3, 7, 7], [3, 3, 8, 8], [4, 4, 7, 7]
  ]);

  const MASTER_POOL_13 = Object.freeze([
    [1, 8, 12, 12], [2, 2, 11, 11], [2, 2, 13, 13], [2, 3, 5, 12], [5, 5, 7, 11],
    [5, 7, 7, 11]
  ]);

  // Pick a deterministic deal matching rules (+ optional targetLevel 1..6)
  function generateDeal(seed, rules, targetLevel) {
    const r = normalizeRules(rules);
    const baseSeed = ((Number(seed) >>> 0) % 99999999) || 1001;
    const wantLv = targetLevel >= 1 && targetLevel <= 6 ? targetLevel : 0;

    // Hybrid high-difficulty pool for Lv.5/6 on target 24:
    // ~40% classic exact-fraction masterpieces + ~60% rare 1–2 solution deals from the full deck
    // so repeated Lv.5/6 rounds never loop over just 6–10 deals.
    if (!r.allowUnsolvable && r.target === 24 && (wantLv === 5 || wantLv === 6) && (baseSeed % 5 < 2)) {
      const pool = (r.range === '13' && wantLv === 6) ? MASTER_POOL_13 : (r.range !== 'jqk1' ? FRACTION_POOL_10 : null);
      if (pool) {
        const candidates = [];
        for (const vals of pool) {
          const sol = solve24(vals, 24);
          if (wantLv === 6 ? (sol.difficulty === 6 || sol.solutionCount <= 2) : sol.requiresFraction) {
            candidates.push({ vals, sol });
          }
        }
        if (candidates.length > 0) {
          const idx = Math.floor(baseSeed / 5) % candidates.length;
          const chosen = candidates[idx];
          return {
            dealSeed: baseSeed,
            cards: valuesToCards(chosen.vals, baseSeed),
            values: chosen.vals.slice(),
            solver: chosen.sol
          };
        }
      }
    }

    const maxTries = wantLv ? 360 : (r.allowUnsolvable ? 1 : 80);
    let bestFallback = null;
    for (let i = 0; i < maxTries; i++) {
      const s = baseSeed + i;
      const cards = dealCardsFromSeed(s, r);
      const values = cards.map(c => cardValue(c, r));
      const sol = solve24(values, r.target);
      if (r.allowUnsolvable) {
        if (!wantLv || sol.difficulty === wantLv || !sol.solvable) {
          return { dealSeed: baseSeed, cards, values, solver: sol };
        }
      } else if (sol.solvable) {
        const matchHard = (wantLv === 5 || wantLv === 6) && (
          sol.difficulty === wantLv ||
          (wantLv === 5 && sol.solutionCount <= 2 && sol.difficulty >= 4) ||
          (wantLv === 6 && sol.solutionCount === 1 && sol.difficulty >= 4)
        );
        if (!wantLv || sol.difficulty === wantLv || matchHard) {
          return { dealSeed: baseSeed, cards, values, solver: sol };
        }
        if (!bestFallback || Math.abs(sol.difficulty - wantLv) < Math.abs(bestFallback.solver.difficulty - wantLv)) {
          bestFallback = { dealSeed: baseSeed, cards, values, solver: sol };
        }
      }
    }
    if (bestFallback) return bestFallback;

    // Guaranteed solvable fallback for exotic custom targets
    const safeVals = r.target === 10 ? [1, 2, 3, 4] : r.target === 36 ? [2, 3, 4, 6] : [1, 2, 3, 4];
    const safeCards = valuesToCards(safeVals, baseSeed);
    return { dealSeed: baseSeed, cards: safeCards, values: safeVals.slice(), solver: solve24(safeVals, r.target) };
  }

  function formatDateKey(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + m + day;
  }

  function isValidDailyKey(str) {
    return typeof str === 'string' && /^\d{8}$/.test(str);
  }

  function dailySequence(dailyKey, rules) {
    const r = normalizeRules(rules);
    const keyNum = Number(dailyKey) || 20261225;
    const plan = r.range === '13'
      ? [1, 1, 2, 2, 3, 3, 4, 5, 5, 6]
      : r.range === 'jqk1'
        ? [1, 1, 1, 2, 2, 2, 3, 3, 4, 4]
        : [1, 1, 2, 2, 3, 3, 4, 4, 5, 5];
    const out = [];
    const seen = new Set();
    for (let idx = 0; idx < 10; idx++) {
      let attempt = 0;
      let deal = null;
      while (attempt < 50) {
        const seed = ((keyNum * 131 + idx * 9973 + attempt * 37) >>> 0) % 99999999 + 1;
        deal = generateDeal(seed, r, r.allowUnsolvable ? 0 : plan[idx]);
        const sig = deal.values.slice().sort((a, b) => a - b).join(',');
        if (!seen.has(sig)) {
          seen.add(sig);
          break;
        }
        attempt++;
      }
      out.push(deal);
    }
    return out;
  }

  // ---- State Machine (hand-written cloneState, zero JSON.parse/stringify) ----
  function makeInitialSlots(cards, rules) {
    return cards.map((cardId, idx) => {
      const v = cardValue(cardId, rules);
      return {
        uid: idx + 1,
        origCardId: cardId,
        val: frac(v, 1),
        label: String(v),
        expr: String(v),
        isIntermediate: false
      };
    });
  }

  function cloneSlot(s) {
    return {
      uid: s.uid,
      origCardId: s.origCardId,
      val: fClone(s.val),
      label: s.label,
      expr: s.expr,
      isIntermediate: s.isIntermediate
    };
  }

  function cloneStep(st) {
    return {
      op: st.op,
      aUid: st.aUid,
      bUid: st.bUid,
      aStr: st.aStr,
      bStr: st.bStr,
      rStr: st.rStr,
      text: st.text,
      newUid: st.newUid
    };
  }

  function cloneSnapshot(snap) {
    return {
      slots: snap.slots.map(cloneSlot),
      nextUid: snap.nextUid,
      steps: snap.steps.map(cloneStep),
      status: snap.status,
      finalExpr: snap.finalExpr
    };
  }

  function cloneState(state) {
    return {
      dealSeed: state.dealSeed,
      dailyKey: state.dailyKey,
      dailyIndex: state.dailyIndex,
      dailyResults: Array.isArray(state.dailyResults)
        ? state.dailyResults.map(r => (r ? { solved: r.solved, skipped: r.skipped, ms: r.ms } : null))
        : [],
      puzzleId: state.puzzleId,
      rules: normalizeRules(state.rules),
      playMode: state.playMode === 'vsai' ? 'vsai' : 'solo',
      aiLevel: Math.max(1, Math.min(6, state.aiLevel | 0 || 3)),
      initialCards: state.initialCards.slice(),
      initialValues: state.initialValues.slice(),
      slots: state.slots.map(cloneSlot),
      nextUid: state.nextUid,
      steps: state.steps.map(cloneStep),
      history: state.history.map(cloneSnapshot),
      historyIndex: state.historyIndex,
      status: state.status,
      finalExpr: state.finalExpr,
      elapsedMs: state.elapsedMs,
      solverDifficulty: state.solverDifficulty,
      solutionCount: state.solutionCount,
      requiresFraction: state.requiresFraction,
      solvable: state.solvable
    };
  }

  function createGameState(opts) {
    const o = opts || {};
    const rules = normalizeRules(o.rules);
    const cards = Array.isArray(o.cards) && o.cards.length === 4
      ? o.cards.slice()
      : dealCardsFromSeed(o.dealSeed || 1001, rules);
    const values = cards.map(c => cardValue(c, rules));
    const sol = solve24(values, rules.target);
    const slots = makeInitialSlots(cards, rules);
    const snap = { slots: slots.map(cloneSlot), nextUid: 5, steps: [], status: 'playing', finalExpr: '' };
    return {
      dealSeed: o.dealSeed || 1001,
      dailyKey: o.dailyKey || null,
      dailyIndex: Number.isInteger(o.dailyIndex) ? o.dailyIndex : 0,
      dailyResults: Array.isArray(o.dailyResults)
        ? o.dailyResults.map(r => (r ? { solved: r.solved, skipped: r.skipped, ms: r.ms } : null))
        : new Array(10).fill(null),
      puzzleId: o.puzzleId || null,
      rules,
      playMode: o.playMode === 'vsai' ? 'vsai' : 'solo',
      aiLevel: Math.max(1, Math.min(6, o.aiLevel | 0 || 3)),
      initialCards: cards,
      initialValues: values,
      slots,
      nextUid: 5,
      steps: [],
      history: [snap],
      historyIndex: 0,
      status: 'playing',
      finalExpr: '',
      elapsedMs: 0,
      solverDifficulty: sol.difficulty,
      solutionCount: sol.solutionCount,
      requiresFraction: sol.requiresFraction,
      solvable: sol.solvable
    };
  }

  function createPuzzleState(puzzleId, playMode, aiLevel) {
    const pz = CLASSIC_PUZZLES.find(p => p.id === puzzleId);
    if (!pz) return null;
    const rules = normalizeRules({ range: pz.range, target: pz.target, allowUnsolvable: false });
    return createGameState({
      dealSeed: 9000 + CLASSIC_PUZZLES.indexOf(pz) + 1,
      puzzleId: pz.id,
      cards: pz.cards,
      rules,
      playMode: playMode || 'solo',
      aiLevel: aiLevel || 3
    });
  }

  function pushSnapshot(st) {
    const nextHist = st.history.slice(0, st.historyIndex + 1);
    nextHist.push({
      slots: st.slots.map(cloneSlot),
      nextUid: st.nextUid,
      steps: st.steps.map(cloneStep),
      status: st.status,
      finalExpr: st.finalExpr
    });
    st.history = nextHist;
    st.historyIndex = nextHist.length - 1;
  }

  function applyMerge(state, aUid, bUid, op) {
    if (!OPS.includes(op)) return { ok: false, error: 'bad_op', state };
    if (state.status !== 'playing' && state.status !== 'wrong_final') {
      return { ok: false, error: 'finished', state };
    }
    if (aUid === bUid) return { ok: false, error: 'same_card', state };
    const idxA = state.slots.findIndex(s => s.uid === aUid);
    const idxB = state.slots.findIndex(s => s.uid === bUid);
    if (idxA === -1 || idxB === -1) return { ok: false, error: 'missing_card', state };

    const a = state.slots[idxA];
    const b = state.slots[idxB];
    const res = fOp(a.val, b.val, op);
    if (!res) return { ok: false, error: 'div_zero', state };

    const st = cloneState(state);
    const newUid = st.nextUid++;
    const aStr = fStr(a.val);
    const bStr = fStr(b.val);
    const rStr = fStr(res);
    const newExpr = '(' + a.expr + ' ' + OP_SYMBOL[op] + ' ' + b.expr + ')';
    const merged = {
      uid: newUid,
      origCardId: -1,
      val: res,
      label: rStr,
      expr: a.isIntermediate || b.isIntermediate
        ? '(' + a.expr + ' ' + OP_SYMBOL[op] + ' ' + b.expr + ')'
        : aStr + ' ' + OP_SYMBOL[op] + ' ' + bStr,
      isIntermediate: true
    };
    const nextSlots = [];
    for (let i = 0; i < st.slots.length; i++) {
      if (i === idxA) nextSlots.push(merged);
      else if (i === idxB) continue;
      else nextSlots.push(st.slots[i]);
    }
    st.slots = nextSlots;
    st.steps.push({
      op,
      aUid,
      bUid,
      aStr,
      bStr,
      rStr,
      text: aStr + ' ' + OP_SYMBOL[op] + ' ' + bStr + ' = ' + rStr,
      newUid
    });

    if (st.slots.length === 1) {
      if (fEq(st.slots[0].val, frac(st.rules.target, 1))) {
        st.status = 'won';
        st.finalExpr = newExpr.replace(/^\((.*)\)$/, '$1');
      } else {
        st.status = 'wrong_final';
        st.finalExpr = newExpr.replace(/^\((.*)\)$/, '$1');
      }
    } else {
      st.status = 'playing';
      st.finalExpr = '';
    }
    pushSnapshot(st);
    return { ok: true, state: st };
  }

  function applyUndo(state) {
    if (state.historyIndex <= 0) return { ok: false, state };
    const st = cloneState(state);
    st.historyIndex--;
    const snap = cloneSnapshot(st.history[st.historyIndex]);
    st.slots = snap.slots;
    st.nextUid = snap.nextUid;
    st.steps = snap.steps;
    st.status = snap.status;
    st.finalExpr = snap.finalExpr;
    return { ok: true, state: st };
  }

  function applyForward(state) {
    if (state.historyIndex >= state.history.length - 1) return { ok: false, state };
    const st = cloneState(state);
    st.historyIndex++;
    const snap = cloneSnapshot(st.history[st.historyIndex]);
    st.slots = snap.slots;
    st.nextUid = snap.nextUid;
    st.steps = snap.steps;
    st.status = snap.status;
    st.finalExpr = snap.finalExpr;
    return { ok: true, state: st };
  }

  function applyJumpToHistory(state, index) {
    if (!Number.isInteger(index) || index < 0 || index >= state.history.length) {
      return { ok: false, state };
    }
    const st = cloneState(state);
    st.historyIndex = index;
    const snap = cloneSnapshot(st.history[index]);
    st.slots = snap.slots;
    st.nextUid = snap.nextUid;
    st.steps = snap.steps;
    st.status = snap.status;
    st.finalExpr = snap.finalExpr;
    return { ok: true, state: st };
  }

  function applyClaimUnsolvable(state) {
    if (!state.rules.allowUnsolvable) return { ok: false, error: 'not_allowed', state };
    if (state.status !== 'playing' && state.status !== 'wrong_final') {
      return { ok: false, error: 'finished', state };
    }
    const st = cloneState(state);
    const sol = solve24(st.initialValues, st.rules.target);
    st.status = sol.solvable ? 'claimed_unsolvable_wrong' : 'claimed_unsolvable_ok';
    st.finalExpr = sol.solvable ? (sol.solutions[0]?.expr || '') : 'NO_SOLUTION';
    pushSnapshot(st);
    return { ok: true, correct: !sol.solvable, state: st };
  }

  function applyExpressionResult(state, rawExpr) {
    if (state.status !== 'playing' && state.status !== 'wrong_final') {
      return { ok: false, error: 'finished', state };
    }
    const parsed = evaluateExpression(rawExpr, state.initialValues, state.rules);
    if (!parsed.ok) return { ok: false, error: parsed.error, state };
    if (!parsed.matchedTarget) {
      return { ok: false, error: 'not_target', valueStr: parsed.valueStr, state };
    }
    const st = cloneState(state);
    // Reset to base snapshot cleanly then record solved snapshot
    st.slots = [{
      uid: st.nextUid++,
      origCardId: -1,
      val: fClone(parsed.value),
      label: parsed.valueStr,
      expr: parsed.normalizedExpr,
      isIntermediate: true
    }];
    st.steps = parsed.steps.map((step, idx) => ({
      op: step.op,
      aUid: 0,
      bUid: 0,
      aStr: step.aStr,
      bStr: step.bStr,
      rStr: step.rStr,
      text: step.text,
      newUid: 100 + idx
    }));
    st.status = 'won';
    st.finalExpr = parsed.normalizedExpr;
    pushSnapshot(st);
    return { ok: true, state: st, parsed };
  }

  // ---- Record Serialization (GAME24-RECORD v1 + FNV-1a checksum) ----
  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }

  function exportRecord(state) {
    const lines = [
      'GAME24-RECORD v1',
      'Deal: ' + state.dealSeed,
      'Daily: ' + (state.dailyKey ? state.dailyKey + ':' + (state.dailyIndex + 1) : '-'),
      'Puzzle: ' + (state.puzzleId || '-'),
      'Rules: ' + encodeRules(state.rules),
      'Cards: ' + state.initialCards.map(cardCode).join(','),
      'Status: ' + state.status,
      'TimeMs: ' + Math.max(0, Math.round(state.elapsedMs || 0)),
      'Expr: ' + (state.finalExpr || '-'),
      'Steps: ' + (state.steps.length ? state.steps.map(s => s.text).join(' ; ') : '-')
    ];
    const body = lines.join('\n');
    return body + '\nChecksum: ' + fnv1a(body);
  }

  function importRecord(text) {
    if (typeof text !== 'string') return { ok: false, error: 'empty' };
    const lines = text.replaceAll('\r\n', '\n').trim().split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 10 || lines[0] !== 'GAME24-RECORD v1') return { ok: false, error: 'header' };
    const checkLine = lines[lines.length - 1];
    if (!checkLine.startsWith('Checksum: ')) return { ok: false, error: 'checksum_missing' };
    const expectedSum = checkLine.slice(10).trim().toLowerCase();
    const body = lines.slice(0, -1).join('\n');
    if (fnv1a(body) !== expectedSum) return { ok: false, error: 'checksum_mismatch' };

    const map = {};
    for (const line of lines.slice(1, -1)) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
    const rules = decodeRules(map.Rules || '10.24.0');
    const cardCodes = (map.Cards || '').split(',').map(s => s.trim()).filter(Boolean);
    if (cardCodes.length !== 4) return { ok: false, error: 'cards' };
    const cards = cardCodes.map(parseCard);
    if (cards.some(id => id < 0 || id > 51)) return { ok: false, error: 'cards' };
    if (new Set(cards).size !== 4) return { ok: false, error: 'duplicate_cards' };

    let dailyKey = null;
    let dailyIndex = 0;
    if (map.Daily && map.Daily !== '-') {
      const parts = map.Daily.split(':');
      if (isValidDailyKey(parts[0])) {
        dailyKey = parts[0];
        dailyIndex = Math.max(0, Math.min(9, (Number(parts[1]) || 1) - 1));
      }
    }
    const puzzleId = map.Puzzle && map.Puzzle !== '-' && CLASSIC_PUZZLES.some(p => p.id === map.Puzzle)
      ? map.Puzzle : null;
    const dealSeed = Math.max(1, parseInt(map.Deal, 10) || 1001);
    const timeMs = Math.max(0, parseInt(map.TimeMs, 10) || 0);
    const expr = map.Expr && map.Expr !== '-' ? map.Expr : '';
    const status = map.Status || 'playing';

    let st = createGameState({ dealSeed, dailyKey, dailyIndex, puzzleId, cards, rules });
    st.elapsedMs = timeMs;

    if (status === 'won' && expr) {
      const applied = applyExpressionResult(st, expr);
      if (applied.ok) {
        st = applied.state;
        st.elapsedMs = timeMs;
      }
    } else if (status === 'claimed_unsolvable_ok' || status === 'claimed_unsolvable_wrong') {
      st.status = status;
      st.finalExpr = expr;
      pushSnapshot(st);
    } else if (status === 'ai_won') {
      st.status = 'ai_won';
      st.finalExpr = expr;
      pushSnapshot(st);
    } else if (map.Steps && map.Steps !== '-') {
      // Replay step-by-step display if partial progress
      const rawSteps = map.Steps.split(' ; ');
      for (const rs of rawSteps) {
        const m = /^(-?\d+(?:\/\d+)?)\s*([+\-−*×/÷])\s*(-?\d+(?:\/\d+)?)\s*=\s*(-?\d+(?:\/\d+)?)$/.exec(rs.trim());
        if (!m) break;
        const opMap = { '+': '+', '-': '-', '−': '-', '*': '*', '×': '*', '/': '/', '÷': '/' };
        const op = opMap[m[2]];
        const aNode = st.slots.find(s => fStr(s.val) === m[1]);
        const bNode = st.slots.find(s => s !== aNode && fStr(s.val) === m[3]);
        if (aNode && bNode && op) {
          const r = applyMerge(st, aNode.uid, bNode.uid, op);
          if (r.ok) st = r.state;
        }
      }
      st.elapsedMs = timeMs;
    }
    return { ok: true, state: st };
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return min + ':' + String(sec).padStart(2, '0');
  }

  const api = {
    DEFAULT_RULES,
    OPS,
    OP_SYMBOL,
    FACE_TEXT,
    CLASSIC_PUZZLES,
    FRACTION_POOL_10,
    MASTER_POOL_13,
    gcd,
    frac,
    fAdd,
    fSub,
    fMul,
    fDiv,
    fOp,
    fEq,
    fIsInt,
    fStr,
    suitOf,
    faceOf,
    cardCode,
    parseCard,
    normalizeRules,
    rulesEqual,
    encodeRules,
    decodeRules,
    cardValue,
    deckForRules,
    makeRng,
    dealCardsFromSeed,
    valuesToCards,
    solve24,
    evaluateExpression,
    generateDeal,
    formatDateKey,
    isValidDailyKey,
    dailySequence,
    cloneState,
    createGameState,
    createPuzzleState,
    applyMerge,
    applyUndo,
    applyForward,
    applyJumpToHistory,
    applyClaimUnsolvable,
    applyExpressionResult,
    exportRecord,
    importRecord,
    formatDuration,
    fnv1a
  };

  root.TwentyFourCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
