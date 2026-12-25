// Gate 5: Record Serialization, Checksum Integrity, Daily 10-Deal Uniqueness, Rule Links & QR SVG
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../twenty-four-core.js');
const { QrEncode } = require('../qr.js');

// 1. Rules encode/decode roundtrip across all combinations
for (const range of ['10', '13', 'jqk1']) {
  for (const target of [10, 24, 36, 42]) {
    for (const allowUnsolvable of [false, true]) {
      const r = { range, target, allowUnsolvable };
      const enc = Core.encodeRules(r);
      const dec = Core.decodeRules(enc);
      assert.deepEqual(dec, r, `Rule roundtrip failed for ${enc}`);
    }
  }
}

// 2. GAME24-RECORD v1 solved puzzle roundtrip + tamper detection
{
  let st = Core.createPuzzleState('pz02-1346');
  const res = Core.applyExpressionResult(st, '6 / (1 - 3 / 4)');
  assert.equal(res.ok, true);
  st = res.state;
  st.elapsedMs = 12340;
  const txt = Core.exportRecord(st);
  assert.match(txt, /^GAME24-RECORD v1/);
  assert.match(txt, /Puzzle: pz02-1346/);
  assert.match(txt, /Checksum: [0-9a-f]{8}$/);

  const loaded = Core.importRecord(txt);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.puzzleId, 'pz02-1346');
  assert.equal(loaded.state.status, 'won');
  assert.equal(loaded.state.elapsedMs, 12340);
  assert.deepEqual(loaded.state.initialCards, st.initialCards);

  // Tamper single character -> must fail checksum
  const tampered = txt.replace('12340', '99999');
  assert.equal(Core.importRecord(tampered).ok, false);
}

// 3. Partial progress record roundtrip
{
  let st = Core.createPuzzleState('pz01-3388');
  const [c1, , c3] = st.slots;
  st = Core.applyMerge(st, c3.uid, c1.uid, '/').state; // 8/3
  const txt = Core.exportRecord(st);
  const loaded = Core.importRecord(txt);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.slots.length, 3);
  assert.ok(loaded.state.slots.some(s => s.label === '8/3'));
}

// 4. Daily 10-deal sequence uniqueness & determinism
{
  const seqA = Core.dailySequence('20261225', { range: '10', target: 24, allowUnsolvable: false });
  const seqB = Core.dailySequence('20261225', { range: '10', target: 24, allowUnsolvable: false });
  assert.equal(seqA.length, 10);
  assert.deepEqual(seqA.map(d => d.values), seqB.map(d => d.values));
  const sigs = new Set(seqA.map(d => d.values.slice().sort((a, b) => a - b).join(',')));
  assert.equal(sigs.size, 10, 'All 10 daily deals must be distinct');
  for (const d of seqA) assert.equal(d.solver.solvable, true);
}

// 5. QR SVG output check (pure JS, offline)
{
  const shareUrl = 'https://peterkuo.github.io/twenty-four/#daily=20261225&r=10.24.0';
  const qr = QrEncode(shareUrl, 'M');
  const svg = qr.toSvg({ pixelSize: 180, margin: 2 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /<path d="M/);
}

console.log('PASS test-record-share: rules(24 combos), GAME24-RECORD v1 + tamper, partial replay, daily-10 unique, QR SVG = OK');
