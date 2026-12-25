// Gate 1: Independent Reference BigInt Rational Solver Differential Test
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const Core = createRequire(import.meta.url)('../twenty-four-core.js');

// Independent exact BigInt rational reference implementation (zero shared code)
function bigGcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}
function mkBig(n, d = 1n) {
  if (d === 0n) return null;
  if (n === 0n) return [0n, 1n];
  if (d < 0n) { n = -n; d = -d; }
  const g = bigGcd(n, d);
  return [n / g, d / g];
}
function refOp(a, b, op) {
  if (op === '+') return mkBig(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
  if (op === '-') return mkBig(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
  if (op === '*') return mkBig(a[0] * b[0], a[1] * b[1]);
  if (op === '/') return b[0] === 0n ? null : mkBig(a[0] * b[1], a[1] * b[0]);
  return null;
}
function refCanSolve(vals, target, requireFracCheck = false) {
  const tBig = BigInt(target);
  let anyInt = false;
  let anyAny = false;
  function rec(arr, usedFrac) {
    if (anyAny && (!requireFracCheck || anyInt)) return;
    if (arr.length === 1) {
      if (arr[0][0] === tBig && arr[0][1] === 1n) {
        anyAny = true;
        if (!usedFrac) anyInt = true;
      }
      return;
    }
    for (let i = 0; i < arr.length; i++) {
      for (let j = 0; j < arr.length; j++) {
        if (i === j) continue;
        const rest = [];
        for (let k = 0; k < arr.length; k++) if (k !== i && k !== j) rest.push(arr[k]);
        for (const op of ['+', '-', '*', '/']) {
          const r = refOp(arr[i], arr[j], op);
          if (!r) continue;
          rest.push(r);
          rec(rest, usedFrac || r[1] !== 1n);
          rest.pop();
        }
      }
    }
  }
  rec(vals.map(v => [BigInt(v), 1n]), false);
  return { solvable: anyAny, requiresFraction: anyAny && !anyInt };
}

let checks = 0;

// 1. Exhaustive check over ALL 715 multisets of 1..10 for target 24
for (let a = 1; a <= 10; a++) {
  for (let b = a; b <= 10; b++) {
    for (let c = b; c <= 10; c++) {
      for (let d = c; d <= 10; d++) {
        const vals = [a, b, c, d];
        const ref = refCanSolve(vals, 24, true);
        const got = Core.solve24(vals, 24, { noCache: true });
        assert.equal(got.solvable, ref.solvable, `solvable mismatch on ${vals}`);
        assert.equal(got.requiresFraction, ref.requiresFraction, `requiresFraction mismatch on ${vals}`);
        // Re-verify every single emitted solution via the independent expression parser!
        for (const sol of got.solutions) {
          const ev = Core.evaluateExpression(sol.asciiExpr, vals, { range: '10', target: 24 });
          assert.equal(ev.ok, true, `Solution failed parse: ${sol.asciiExpr} on ${vals}`);
          assert.equal(ev.matchedTarget, true, `Solution != 24: ${sol.asciiExpr} -> ${ev.valueStr}`);
          checks++;
        }
        checks++;
      }
    }
  }
}

// 2. Sampled 1..13 hands across custom targets (10, 24, 36)
const rng = Core.makeRng(20261225);
for (const target of [10, 24, 36]) {
  for (let t = 0; t < 180; t++) {
    const vals = [0, 1, 2, 3].map(() => 1 + Math.floor(rng() * 13));
    const ref = refCanSolve(vals, target, true);
    const got = Core.solve24(vals, target, { noCache: true });
    assert.equal(got.solvable, ref.solvable, `1-13 target=${target} mismatch on ${vals}`);
    assert.equal(got.requiresFraction, ref.requiresFraction, `1-13 frac mismatch on ${vals} target=${target}`);
    if (got.solutions.length > 0) {
      const ev = Core.evaluateExpression(got.solutions[0].asciiExpr, vals, { range: '13', target });
      assert.equal(ev.ok && ev.matchedTarget, true);
    }
    checks++;
  }
}

// 3. Cross-check ALL 10 CLASSIC_PUZZLES, FRACTION_POOL_10, MASTER_POOL_13
for (const p of Core.CLASSIC_PUZZLES) {
  const got = Core.solve24(p.values, p.target, { noCache: true });
  assert.equal(got.solvable, true, `Classic puzzle unsolvable: ${p.id}`);
  checks++;
}
for (const v of Core.FRACTION_POOL_10) {
  const got = Core.solve24(v, 24, { noCache: true });
  assert.equal(got.requiresFraction, true, `FRACTION_POOL_10 not fraction-required: ${v}`);
  checks++;
}
for (const v of Core.MASTER_POOL_13) {
  const got = Core.solve24(v, 24, { noCache: true });
  assert.equal(got.requiresFraction, true, `MASTER_POOL_13 not fraction-required: ${v}`);
  checks++;
}

console.log(`PASS test-differential: ${checks} independent BigInt rational checks (all 715 1-10 multisets + 540 1-13/multi-target deals + banks) = 100% match`);
