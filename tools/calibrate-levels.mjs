// Gate 3: Lv.1-Lv.6 Calibration Gate (Monotonic Solve Rate ↑, Think Time ↓, Solver Accuracy 100%, P95 Latency)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const Core = createRequire(import.meta.url)('../twenty-four-core.js');
const AI = createRequire(import.meta.url)('../twenty-four-ai.js');

const N_DEALS = 400;
const deals = [];
const rng = Core.makeRng(240024);

// Balanced mixed benchmark pool: 70% random 1-10/1-13 deals + 30% hard fraction traps
for (let i = 0; i < N_DEALS; i++) {
  if (i % 10 < 3) {
    const src = i % 2 === 0 ? Core.FRACTION_POOL_10 : Core.MASTER_POOL_13;
    const vals = src[Math.floor(rng() * src.length)];
    deals.push({ seed: 10000 + i, vals });
  } else {
    const maxV = i % 3 === 0 ? 13 : 10;
    const vals = [0, 1, 2, 3].map(() => 1 + Math.floor(rng() * maxV));
    deals.push({ seed: 20000 + i, vals });
  }
}

// 1. Measure solver P95 latency & accuracy (no cache!)
const times = [];
for (const d of deals) {
  const t0 = performance.now();
  const s = Core.solve24(d.vals, 24, { noCache: true });
  times.push(performance.now() - t0);
  if (s.solvable) {
    const ev = Core.evaluateExpression(s.solutions[0].asciiExpr, d.vals, { range: '13', target: 24 });
    assert.equal(ev.ok && ev.matchedTarget, true, `Solver produced invalid expression on ${d.vals}`);
  }
}
times.sort((a, b) => a - b);
const p95 = times[Math.floor(times.length * 0.95)];
assert.ok(p95 <= 50, `Solver P95 latency too high: ${p95.toFixed(2)}ms`);

// 2. Measure Lv.1..Lv.6 solve rates & mean think times
const rows = [];
for (let lv = 1; lv <= 6; lv++) {
  let solved = 0;
  let fracSolved = 0;
  let fracTotal = 0;
  let sumMs = 0;
  for (const d of deals) {
    const plan = AI.planAiRace(d.vals, 24, lv, d.seed);
    if (plan.willSolve) solved++;
    if (plan.requiresFraction) {
      fracTotal++;
      if (plan.willSolve) fracSolved++;
    }
    sumMs += plan.thinkMs;
  }
  const solveRate = solved / N_DEALS;
  const fracRate = fracTotal ? fracSolved / fracTotal : 0;
  const avgSec = sumMs / N_DEALS / 1000;
  rows.push({ lv, solveRate, fracRate, avgSec });
}

for (const r of rows) {
  console.log(`Lv.${r.lv}: solveRate=${(r.solveRate * 100).toFixed(1)}% | fracRate=${(r.fracRate * 100).toFixed(1)}% | avgThink=${r.avgSec.toFixed(2)}s`);
}

// Strict monotonic gates across Lv.1 -> Lv.6
for (let i = 1; i < rows.length; i++) {
  assert.ok(
    rows[i].solveRate > rows[i - 1].solveRate,
    `Solve rate not strictly increasing: Lv.${rows[i].lv} (${rows[i].solveRate}) <= Lv.${rows[i - 1].lv} (${rows[i - 1].solveRate})`
  );
  assert.ok(
    rows[i].avgSec < rows[i - 1].avgSec,
    `Avg think time not strictly decreasing: Lv.${rows[i].lv} (${rows[i].avgSec}) >= Lv.${rows[i - 1].lv} (${rows[i - 1].avgSec})`
  );
}
assert.ok(rows[5].solveRate >= 0.98, `Lv.6 solve rate must be >= 98%, got ${rows[5].solveRate}`);
assert.ok(rows[0].solveRate <= 0.65, `Lv.1 solve rate should stay approachable <= 65%, got ${rows[0].solveRate}`);

console.log(`PASS calibrate-levels: n=${N_DEALS}, solver 100% accurate, P95=${p95.toFixed(2)}ms, L1->L6 strictly monotonic`);
