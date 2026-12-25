// Gate 4: Targeted Mutation Testing (12 P0/P1 mutants in isolated temp copies — expect 100% KILLED)
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const coreSrc = readFileSync('twenty-four-core.js', 'utf8');
const aiSrc = readFileSync('twenty-four-ai.js', 'utf8');

const mutants = [
  { id: 'M01', file: 'core', name: 'Disable gcd reduction in frac()', find: 'const g = gcd(sn, sd);', repl: 'const g = 1;' },
  { id: 'M02', file: 'core', name: 'Allow division by zero', find: 'function fDiv(a, b) { return b.n === 0 ? null : frac(a.n * b.d, a.d * b.n); }', repl: 'function fDiv(a, b) { return frac(a.n * b.d, a.d * (b.n || 1)); }' },
  { id: 'M03', file: 'core', name: 'Break fSub formula', find: 'function fSub(a, b) { return frac(a.n * b.d - b.n * a.d, a.d * b.d); }', repl: 'function fSub(a, b) { return frac(a.n * b.d + b.n * a.d, a.d * b.d); }' },
  { id: 'M04', file: 'core', name: 'Skip reverse order subtraction in solver', find: 'if (!fEq(a.val, b.val)) {', repl: 'if (false) {' },
  { id: 'M05', file: 'core', name: 'Break requiresFraction check', find: 'requiresFraction: solutions.length > 0 && intCnt === 0,', repl: 'requiresFraction: false,' },
  { id: 'M06', file: 'core', name: 'Break card multiset check in parser', find: 'if (expected.length !== actual.length || expected.some((v, idx) => v !== actual[idx])) {', repl: 'if (false) {' },
  { id: 'M07', file: 'core', name: 'Allow merging card with itself', find: 'if (aUid === bUid) return { ok: false, error: \'same_card\', state };', repl: 'if (false) return { ok: false, error: \'same_card\', state };' },
  { id: 'M08', file: 'core', name: 'Break victory target comparison', find: 'if (fEq(st.slots[0].val, frac(st.rules.target, 1))) {', repl: 'if (st.slots[0].val.n === 23) {' },
  { id: 'M09', file: 'core', name: 'Break Undo history decrement', find: 'st.historyIndex--;', repl: 'st.historyIndex = st.historyIndex;' },
  { id: 'M10', file: 'core', name: 'Skip FNV-1a checksum verification on import', find: 'if (fnv1a(body) !== expectedSum) return { ok: false, error: \'checksum_mismatch\' };', repl: 'if (false) return { ok: false, error: \'checksum_mismatch\' };' },
  { id: 'M11', file: 'core', name: 'Break J/Q/K = 1 kids rule', find: 'if (f >= 10 && r.range === \'jqk1\') return 1;', repl: 'if (false) return 1;' },
  { id: 'M12', file: 'ai',   name: 'Break AI Lv.6 think time calibration', find: '6: { name: \'Master\',   baseSolveRate: 1.00, fracSolveRate: 1.00, unsolvableRate: 1.00, minMs: 2000,  maxMs: 4900,  penaltyPerFew: 600,  fracExtraMs: 1400 }', repl: '6: { name: \'Master\',   baseSolveRate: 0.40, fracSolveRate: 0.01, unsolvableRate: 0.10, minMs: 30000, maxMs: 35000, penaltyPerFew: 5000, fracExtraMs: 12000 }' }
];

const harness = `
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('./twenty-four-core.js');
const A = createRequire(import.meta.url)('./twenty-four-ai.js');

assert.deepEqual(C.frac(4, 6), { n: 2, d: 3 });
assert.equal(C.fDiv(C.frac(5, 1), C.frac(0, 1)), null);
assert.deepEqual(C.fSub(C.frac(5, 1), C.frac(2, 1)), { n: 3, d: 1 });
assert.equal(C.solve24([3, 3, 8, 8], 24).requiresFraction, true);
assert.equal(C.solve24([3, 3, 8, 8], 24).solvable, true);
assert.equal(C.solve24([1, 4, 5, 6], 24).solutionCount, 2);
assert.equal(C.evaluateExpression('3 * 8', [3, 3, 8, 8], { range: '10', target: 24 }).ok, false);
assert.equal(C.cardValue(12, { range: 'jqk1', target: 24 }), 1);

let st = C.createPuzzleState('pz01-3388');
assert.equal(C.applyMerge(st, st.slots[0].uid, st.slots[0].uid, '+').ok, false);
const [c1, c2, c3, c4] = st.slots;
st = C.applyMerge(st, c3.uid, c1.uid, '/').state;
st = C.applyMerge(st, c2.uid, st.slots.find(s => s.label === '8/3').uid, '-').state;
st = C.applyMerge(st, c4.uid, st.slots.find(s => s.label === '1/3').uid, '/').state;
assert.equal(st.status, 'won');
const rec = C.exportRecord(st);
assert.equal(C.importRecord(rec.replace('Checksum: ', 'Checksum: deadbeef')).ok, false);
st = C.applyUndo(st).state;
assert.equal(st.slots.length, 2);

let solved6 = 0;
for (let i = 0; i < 60; i++) {
  if (A.planAiRace([3, 3, 8, 8], 24, 6, 100 + i).willSolve) solved6++;
}
assert.ok(solved6 >= 55);
`;

const dir = mkdtempSync(join(tmpdir(), 'tf-mut-'));
let killed = 0;
try {
  // Sanity: unmutated baseline must pass
  writeFileSync(join(dir, 'twenty-four-core.js'), coreSrc);
  writeFileSync(join(dir, 'twenty-four-ai.js'), aiSrc);
  writeFileSync(join(dir, 'harness.mjs'), harness);
  execFileSync(process.execPath, [join(dir, 'harness.mjs')], { stdio: 'pipe' });

  for (const m of mutants) {
    const src = m.file === 'core' ? coreSrc : aiSrc;
    assert.ok(src.includes(m.find), `Mutant ${m.id} pattern not found`);
    const mutated = src.replace(m.find, m.repl);
    writeFileSync(join(dir, 'twenty-four-core.js'), m.file === 'core' ? mutated : coreSrc);
    writeFileSync(join(dir, 'twenty-four-ai.js'), m.file === 'ai' ? mutated : aiSrc);
    let survived = false;
    try {
      execFileSync(process.execPath, [join(dir, 'harness.mjs')], { stdio: 'pipe' });
      survived = true;
    } catch {
      killed++;
    }
    if (survived) throw new Error(`SURVIVED ${m.id}: ${m.name}`);
  }
  console.log(`PASS test-mutation: ${killed}/${mutants.length} KILLED (100%)`);
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}
