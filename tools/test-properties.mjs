// Gate 2: Property-Based Invariants, Zero Float Drift, Safe Parser & State Symmetry
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const Core = createRequire(import.meta.url)('../twenty-four-core.js');

let checks = 0;

// 1. Exact rational zero float drift & zero -0
{
  const eight = Core.frac(8, 1);
  const three = Core.frac(3, 1);
  const step1 = Core.fDiv(eight, three);       // 8/3
  const step2 = Core.fSub(three, step1);       // 1/3
  const step3 = Core.fDiv(eight, step2);       // 24/1 EXACT!
  assert.deepEqual(step3, { n: 24, d: 1 });
  assert.equal(Core.fStr(step3), '24');

  // Verify classic 0.1+0.2 style fraction identity: 1/3 + 1/6 = 1/2
  assert.deepEqual(Core.fAdd(Core.frac(1, 3), Core.frac(1, 6)), { n: 1, d: 2 });
  // Zero never becomes -0
  const zero1 = Core.frac(-0, 5);
  const zero2 = Core.fSub(Core.frac(3, 7), Core.frac(3, 7));
  assert.equal(Object.is(zero1.n, -0), false);
  assert.equal(Object.is(zero2.n, -0), false);
  assert.equal(Core.fDiv(eight, zero1), null);
  assert.equal(Core.frac(4, 0), null);
  // Sign always lives in numerator
  assert.deepEqual(Core.frac(4, -6), { n: -2, d: 3 });
  assert.deepEqual(Core.frac(-4, -6), { n: 2, d: 3 });
  checks += 9;
}

// 2. Classic 10 puzzles: unique sorted multisets, valid distinct deck cards, zero duplicates
{
  const seenMultisets = new Set();
  for (const pz of Core.CLASSIC_PUZZLES) {
    assert.equal(pz.cards.length, 4);
    assert.equal(new Set(pz.cards).size, 4, `Duplicate card IDs in ${pz.id}`);
    for (const cid of pz.cards) {
      assert.ok(cid >= 0 && cid <= 51, `Out of range card ID in ${pz.id}`);
    }
    const vals = pz.cards.map(c => Core.cardValue(c, { range: pz.range, target: pz.target }));
    assert.deepEqual(vals.slice().sort((a, b) => a - b), pz.values.slice().sort((a, b) => a - b));
    const sig = pz.values.slice().sort((a, b) => a - b).join(',');
    assert.equal(seenMultisets.has(sig), false, `Duplicate classic puzzle multiset: ${sig}`);
    seenMultisets.add(sig);
    checks++;
  }
}

// 3. Exact 2-step merge victory & strict Undo/Forward symmetry on 3,3,8,8
{
  let st = Core.createPuzzleState('pz01-3388');
  const orig = Core.cloneState(st);
  const [c1, c2, c3, c4] = st.slots;
  // c1=3, c2=3, c3=8, c4=8
  let r = Core.applyMerge(st, c3.uid, c1.uid, '/'); // 8/3
  assert.equal(r.ok, true); st = r.state;
  assert.equal(st.slots.length, 3);
  const f83 = st.slots.find(s => s.label === '8/3');
  assert.ok(f83);

  r = Core.applyMerge(st, c2.uid, f83.uid, '-'); // 3 - 8/3 = 1/3
  assert.equal(r.ok, true); st = r.state;
  assert.equal(st.slots.length, 2);
  const f13 = st.slots.find(s => s.label === '1/3');
  assert.ok(f13);

  r = Core.applyMerge(st, c4.uid, f13.uid, '/'); // 8 / (1/3) = 24!
  assert.equal(r.ok, true); st = r.state;
  assert.equal(st.slots.length, 1);
  assert.equal(st.status, 'won');

  // Undo all 3 steps -> exact restore of initial state
  for (let i = 0; i < 3; i++) {
    const u = Core.applyUndo(st);
    assert.equal(u.ok, true); st = u.state;
  }
  assert.equal(st.status, 'playing');
  assert.equal(st.slots.length, 4);
  assert.deepEqual(st.slots.map(s => s.label), orig.slots.map(s => s.label));

  // Forward all 3 steps -> exact restore of victory
  for (let i = 0; i < 3; i++) {
    const f = Core.applyForward(st);
    assert.equal(f.ok, true); st = f.state;
  }
  assert.equal(st.status, 'won');
  assert.equal(Core.applyForward(st).ok, false);
  // Original state was never mutated
  assert.equal(orig.steps.length, 0);
  checks += 12;
}

// 4. Safe expression parser validation & injection resistance
{
  const ok1 = Core.evaluateExpression('8 / (3 - 8 / 3)', [3, 3, 8, 8], { range: '10', target: 24 });
  assert.equal(ok1.ok && ok1.matchedTarget, true);
  assert.equal(ok1.valueStr, '24');

  const okUnicode = Core.evaluateExpression('6 ÷ (1 − 3 ÷ 4)', [1, 3, 4, 6], { range: '10', target: 24 });
  assert.equal(okUnicode.ok && okUnicode.matchedTarget, true);

  const okJqk1 = Core.evaluateExpression('(K + Q + 4) * 4', [1, 1, 4, 4], { range: 'jqk1', target: 24 });
  assert.equal(okJqk1.ok && okJqk1.matchedTarget, true);

  const badDiv0 = Core.evaluateExpression('8 / (3 - 3) + 8', [3, 3, 8, 8], { range: '10', target: 24 });
  assert.equal(badDiv0.ok, false);
  assert.equal(badDiv0.error, 'div_zero');

  const badInject = Core.evaluateExpression('process.exit(1)', [1, 2, 3, 4], { range: '10', target: 24 });
  assert.equal(badInject.ok, false);
  assert.equal(badInject.error, 'bad_char');

  const badMismatch = Core.evaluateExpression('3 * 8', [3, 3, 8, 8], { range: '10', target: 24 });
  assert.equal(badMismatch.ok, false);
  assert.equal(badMismatch.error, 'cards_mismatch');

  const wrongVal = Core.evaluateExpression('3 + 3 + 8 + 8', [3, 3, 8, 8], { range: '10', target: 24 });
  assert.equal(wrongVal.ok, true);
  assert.equal(wrongVal.matchedTarget, false);
  assert.equal(wrongVal.valueStr, '22');

  // Cannot merge card with itself
  const st0 = Core.createPuzzleState('pz01-3388');
  assert.equal(Core.applyMerge(st0, st0.slots[0].uid, st0.slots[0].uid, '+').ok, false);
  checks += 8;
}

// 5. Wrong final & unsolvable claim checks
{
  let st = Core.createGameState({ dealSeed: 1, cards: [0, 13, 26, 39], rules: { range: '10', target: 24, allowUnsolvable: true } }); // 1,1,1,1
  assert.equal(st.solvable, false);
  const claim = Core.applyClaimUnsolvable(st);
  assert.equal(claim.ok, true);
  assert.equal(claim.correct, true);
  assert.equal(claim.state.status, 'claimed_unsolvable_ok');

  let st2 = Core.createPuzzleState('pz01-3388');
  st2.rules.allowUnsolvable = true;
  const wrongClaim = Core.applyClaimUnsolvable(st2);
  assert.equal(wrongClaim.correct, false);
  assert.equal(wrongClaim.state.status, 'claimed_unsolvable_wrong');
  checks += 6;
}

console.log(`PASS test-properties: ${checks} exact rational, symmetry, parser-security, classic-deck & claim checks = OK`);
