// 1,000-game headless state-machine stress test for twenty-four
// Uses shared-invariants.mjs against the real TwentyFourCore & TwentyFourAI engines.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Invariants, runStressTest } from '../../webapp-kit/tools/shared-invariants.mjs';

const require = createRequire(import.meta.url);
const Core = require('../twenty-four-core.js');
const AI = require('../twenty-four-ai.js');

const ALLOWED_STATES = [
  'playing',
  'won',
  'wrong_final',
  'ai_won',
  'claimed_unsolvable_ok',
  'claimed_unsolvable_wrong'
];

// ---------------------------------------------------------------------------
// Pre-flight regression tests for edge bugs caught in 7-point audit
// ---------------------------------------------------------------------------
{
  // frac() must reject NaN / Infinity / non-integer / boolean / null
  assert.equal(Core.frac(NaN, 1), null);
  assert.equal(Core.frac(Infinity, 1), null);
  assert.equal(Core.frac(-Infinity, 1), null);
  assert.equal(Core.frac(1.5, 1), null);
  assert.equal(Core.frac(true, 1), null);
  assert.equal(Core.frac(null, 1), null);
  assert.equal(Core.frac(1, NaN), null);
  assert.equal(Core.frac(1, 0), null);
  assert.deepEqual(Core.frac(-0, 3), { n: 0, d: 1 });
  assert.equal(Object.is(Core.frac(-0, 3).n, -0), false);

  // cardCode() must reject NaN / float / null / out-of-range
  assert.equal(Core.cardCode(NaN), '??');
  assert.equal(Core.cardCode(null), '??');
  assert.equal(Core.cardCode(1.5), '??');
  assert.equal(Core.cardCode(-1), '??');
  assert.equal(Core.cardCode(52), '??');

  // normalizeRules() must reject boolean / null / '' target penetration
  assert.equal(Core.normalizeRules({ target: true }).target, 24);
  assert.equal(Core.normalizeRules({ target: false }).target, 24);
  assert.equal(Core.normalizeRules({ target: null }).target, 24);
  assert.equal(Core.normalizeRules({ target: '' }).target, 24);
  assert.equal(Core.normalizeRules({ target: 12.5 }).target, 24);
  assert.equal(Core.normalizeRules({ target: 10 }).target, 10);

  // importRecord() must keep history snapshot aligned with claimed_unsolvable_* and ai_won
  const unsolv = Core.createGameState({
    dealSeed: 77,
    cards: [0, 13, 26, 39],
    rules: { range: '10', target: 24, allowUnsolvable: true }
  });
  const claimed = Core.applyClaimUnsolvable(unsolv);
  assert.equal(claimed.ok, true);
  assert.equal(claimed.state.status, 'claimed_unsolvable_ok');
  const impClaim = Core.importRecord(Core.exportRecord(claimed.state));
  assert.equal(impClaim.ok, true);
  assert.equal(impClaim.state.status, 'claimed_unsolvable_ok');
  assert.equal(impClaim.state.history[impClaim.state.historyIndex].status, 'claimed_unsolvable_ok');

  const aiLost = Core.cloneState(Core.createPuzzleState('pz01-3388', 'vsai', 6));
  aiLost.status = 'ai_won';
  aiLost.finalExpr = '8 ÷ (3 − 8 ÷ 3)';
  aiLost.elapsedMs = 4200;
  const impAi = Core.importRecord(Core.exportRecord(aiLost));
  assert.equal(impAi.ok, true);
  assert.equal(impAi.state.status, 'ai_won');
  assert.equal(impAi.state.finalExpr, '8 ÷ (3 − 8 ÷ 3)');
  assert.equal(impAi.state.history[impAi.state.historyIndex].status, 'ai_won');
}

// ---------------------------------------------------------------------------
// Deterministic PRNG helper for action selection
// ---------------------------------------------------------------------------
function nextInt(rng, max) {
  return Math.floor(rng() * max);
}

// Sanitizer matching single-player all-visible design:
// strips internal envelope fields (seenReqIds, controllerEpoch, seed) from exported view snapshot.
function sanitizeStateForPlayer(env, _playerId) {
  const c = env.core;
  return {
    phase: env.phase,
    seq: env.seq,
    dealSeed: c.dealSeed,
    dailyKey: c.dailyKey,
    dailyIndex: c.dailyIndex,
    puzzleId: c.puzzleId,
    rules: { ...c.rules },
    playMode: c.playMode,
    aiLevel: c.aiLevel,
    status: c.status,
    initialCards: c.initialCards.slice(),
    initialValues: c.initialValues.slice(),
    slots: c.slots.map(s => ({
      uid: s.uid,
      origCardId: s.origCardId,
      val: { n: s.val.n, d: s.val.d },
      label: s.label,
      expr: s.expr,
      isIntermediate: s.isIntermediate
    })),
    steps: c.steps.map(st => ({ ...st })),
    historyIndex: c.historyIndex,
    finalExpr: c.finalExpr,
    elapsedMs: c.elapsedMs,
    solverDifficulty: c.solverDifficulty,
    solutionCount: c.solutionCount,
    requiresFraction: c.requiresFraction,
    solvable: c.solvable
  };
}

function cloneEnvelope(env) {
  return {
    phase: env.phase,
    seq: env.seq,
    controllerEpoch: env.controllerEpoch,
    seenReqIds: env.seenReqIds.slice(),
    core: Core.cloneState(env.core)
  };
}

// Adapter for runStressTest — exercises real TwentyFourCore & TwentyFourAI
const adapter = {
  createGame(seed) {
    const rng = Core.makeRng(seed * 7919 + 13);
    const rangeRoll = seed % 3;
    const range = rangeRoll === 0 ? '10' : rangeRoll === 1 ? '13' : 'jqk1';
    const targetRoll = seed % 5;
    const target = targetRoll === 0 ? 24 : targetRoll === 1 ? 10 : targetRoll === 2 ? 36 : targetRoll === 3 ? 24 : (1 + (seed % 40));
    const allowUnsolvable = seed % 4 === 0;
    const playMode = seed % 2 === 0 ? 'solo' : 'vsai';
    const aiLevel = 1 + (seed % 6);

    let core;
    if (seed % 17 === 0) {
      const pz = Core.CLASSIC_PUZZLES[seed % Core.CLASSIC_PUZZLES.length];
      core = Core.createPuzzleState(pz.id, playMode, aiLevel);
    } else {
      const dealt = Core.generateDeal(seed, { range, target, allowUnsolvable }, aiLevel);
      core = Core.createGameState({
        dealSeed: dealt.dealSeed,
        cards: dealt.cards,
        rules: { range, target, allowUnsolvable },
        playMode,
        aiLevel
      });
    }
    // Small deterministic bump so rng variable isn't unused
    core.elapsedMs = nextInt(rng, 250);

    return {
      phase: core.status,
      seq: 0,
      controllerEpoch: 0,
      seenReqIds: [],
      core
    };
  },

  getTotalResources(env) {
    // Card-slot conservation: remaining slots + executed steps always equals 4 initial cards
    return env.core.slots.length + env.core.steps.length;
  },

  isGameOver(env) {
    return env.core.status === 'won' ||
      env.core.status === 'ai_won' ||
      env.core.status === 'claimed_unsolvable_ok' ||
      env.core.status === 'claimed_unsolvable_wrong';
  },

  getCurrentActor(_env) {
    return 0;
  },

  generateRandomAction(env, _actorId, actionSeed) {
    const rng = Core.makeRng(actionSeed * 104729 + 31);
    const c = env.core;

    // Occasionally test claiming unsolvable when enabled
    if (c.rules.allowUnsolvable && (!c.solvable || rng() < 0.08)) {
      return { type: 'claim_unsolvable' };
    }

    // If wrong_final reached, undo or submit valid expression / claim
    if (c.status === 'wrong_final') {
      if (c.solvable && rng() < 0.5) {
        const sol = Core.solve24(c.initialValues, c.rules.target);
        if (sol.solvable && sol.solutions[0]) {
          return { type: 'expr', raw: sol.solutions[0].asciiExpr };
        }
      }
      return { type: 'undo' };
    }

    // On solvable deals, finish via expression validator ~18% of the time
    if (c.solvable && rng() < 0.18) {
      const sol = Core.solve24(c.initialValues, c.rules.target);
      if (sol.solvable && sol.solutions[0]) {
        return { type: 'expr', raw: sol.solutions[0].asciiExpr };
      }
    }

    // On unsolvable deals with allowUnsolvable off (rare exotic custom target), settle cleanly
    if (!c.solvable && !c.rules.allowUnsolvable) {
      return { type: 'ai_timeout_finish' };
    }

    // Occasionally test undo / forward / history jump
    const roll = rng();
    if (c.historyIndex > 0 && roll < 0.12) {
      return { type: 'undo' };
    }
    if (c.historyIndex < c.history.length - 1 && roll < 0.22) {
      return { type: 'forward' };
    }
    if (c.history.length > 1 && roll < 0.27) {
      return { type: 'jump', index: nextInt(rng, c.history.length) };
    }

    // Simulate AI race finishing on some vsai games
    if (c.playMode === 'vsai' && roll < 0.30) {
      const plan = AI.planAiRace(c.initialValues, c.rules.target, c.aiLevel, c.dealSeed);
      if (plan.willSolve) {
        return { type: 'ai_won', expr: plan.revealExpr, thinkMs: plan.thinkMs };
      }
    }

    // Otherwise perform a valid merge (or deliberate div_zero rejection test occasionally)
    if (c.slots.length >= 2) {
      const i = nextInt(rng, c.slots.length);
      let j = nextInt(rng, c.slots.length - 1);
      if (j >= i) j++;
      const ops = Core.OPS;
      const op = ops[nextInt(rng, ops.length)];
      return { type: 'merge', aUid: c.slots[i].uid, bUid: c.slots[j].uid, op };
    }

    return { type: 'undo' };
  },

  applyAction(env, action) {
    // [#9 Out-of-order seq check] Drop stale/replayed seq packets
    if (typeof action.seq === 'number' && action.seq < env.seq) {
      return env;
    }
    // [#2 Idempotency check] Drop duplicate reqId
    if (action.reqId && env.seenReqIds.includes(action.reqId)) {
      return env;
    }

    const next = cloneEnvelope(env);
    let c = next.core;
    let mutated = false;

    if (action.type === 'merge') {
      const res = Core.applyMerge(c, action.aUid, action.bUid, action.op);
      if (res.ok) {
        c = res.state;
        mutated = true;
      }
    } else if (action.type === 'undo') {
      const res = Core.applyUndo(c);
      if (res.ok) {
        c = res.state;
        mutated = true;
      }
    } else if (action.type === 'forward') {
      const res = Core.applyForward(c);
      if (res.ok) {
        c = res.state;
        mutated = true;
      }
    } else if (action.type === 'jump') {
      const res = Core.applyJumpToHistory(c, action.index);
      if (res.ok) {
        c = res.state;
        mutated = true;
      }
    } else if (action.type === 'claim_unsolvable') {
      const res = Core.applyClaimUnsolvable(c);
      if (res.ok) {
        c = res.state;
        mutated = true;
      }
    } else if (action.type === 'expr') {
      const res = Core.applyExpressionResult(c, action.raw);
      if (res.ok) {
        c = res.state;
        mutated = true;
      }
    } else if (action.type === 'ai_won' || action.type === 'ai_timeout_finish') {
      if (c.status === 'playing') {
        c.status = 'ai_won';
        c.finalExpr = action.expr || 'NO_SOLUTION';
        c.elapsedMs = Math.max(c.elapsedMs || 0, action.thinkMs || 0);
        // Mirror history snapshot alignment
        c.history = c.history.slice(0, c.historyIndex + 1);
        c.history.push({
          slots: c.slots.map(s => ({ ...s, val: { n: s.val.n, d: s.val.d } })),
          nextUid: c.nextUid,
          steps: c.steps.map(st => ({ ...st })),
          status: c.status,
          finalExpr: c.finalExpr
        });
        c.historyIndex = c.history.length - 1;
        mutated = true;
      }
    }

    next.core = c;
    next.phase = c.status;
    if (action.reqId) {
      next.seenReqIds.push(action.reqId);
      if (next.seenReqIds.length > 64) next.seenReqIds.shift();
    }
    if (mutated) {
      next.seq = env.seq + 1;
    } else {
      next.seq = env.seq + 1; // Advance envelope seq so stale-seq check in runner always tests < current
    }
    return next;
  },

  simulateReconnectTakeover(env, _actorId) {
    const next = cloneEnvelope(env);
    next.controllerEpoch++;
    // Verify record export/import round-trip survives reconnect seamlessly
    const raw = Core.exportRecord(next.core);
    const reimp = Core.importRecord(raw);
    assert.equal(reimp.ok, true, 'exportRecord -> importRecord failed on reconnect');
    assert.equal(reimp.state.status, next.core.status === 'wrong_final' ? 'wrong_final' : next.core.status);
    assert.equal(reimp.state.history[reimp.state.historyIndex].status, reimp.state.status);
    return next;
  },

  checkCustomInvariants(env, expectedTotal) {
    const c = env.core;
    // Card identity invariants
    assert.equal(c.initialCards.length, 4);
    assert.equal(new Set(c.initialCards).size, 4);
    for (const cid of c.initialCards) {
      assert.ok(Number.isInteger(cid) && cid >= 0 && cid <= 51);
    }
    // Conservation of slots + steps
    assert.equal(c.slots.length + c.steps.length, expectedTotal);
    // Exact reduced rational invariant on every slot (d > 0, gcd = 1, never -0)
    for (const s of c.slots) {
      assert.ok(Number.isSafeInteger(s.val.n) && Number.isSafeInteger(s.val.d));
      assert.ok(s.val.d > 0);
      assert.equal(Object.is(s.val.n, -0), false);
      assert.equal(Core.gcd(s.val.n, s.val.d), 1);
      if (s.val.n === 0) assert.equal(s.val.d, 1);
    }
    // History / status single-source-of-truth invariant
    assert.ok(c.historyIndex >= 0 && c.historyIndex < c.history.length);
    const snap = c.history[c.historyIndex];
    assert.equal(snap.status, c.status, `history snapshot status (${snap.status}) != state.status (${c.status})`);
    assert.equal(snap.slots.length, c.slots.length);
    assert.equal(snap.steps.length, c.steps.length);
    // Envelope phase mirrors core status
    assert.equal(env.phase, c.status);
  },

  serialize(env) {
    return JSON.stringify(env);
  },

  deserialize(raw) {
    return JSON.parse(raw);
  },

  sanitizeStateForPlayer,

  deriveUIState(env, _actorId) {
    const c = env.core;
    const evaluation = AI.buildEvaluation(c.initialValues, c.rules.target);
    const hint = evaluation.firstStepHint ? AI.locateFirstStepSlots(c.slots, evaluation.firstStepHint) : null;
    const plan = c.playMode === 'vsai' ? AI.planAiRace(c.initialValues, c.rules.target, c.aiLevel, c.dealSeed) : null;
    return { evaluation, hint, plan };
  },

  cleanup(env) {
    env.seenReqIds.length = 0;
  }
};

runStressTest(adapter, {
  games: 1000,
  maxActionsPerGame: 60,
  baseSeed: 42,
  allowedStates: ALLOWED_STATES,
  maxHeapGrowthMB: 60,
  secretKeys: ['seenReqIds', 'controllerEpoch', 'seed', 'deck', 'holeCards', 'hand', 'wall', 'stock'],
  label: 'twenty-four'
});

// Verify standalone Invariants.checkSerializationSymmetry on final record sample
Invariants.checkSerializationSymmetry(
  Core.createPuzzleState('pz01-3388'),
  JSON.stringify,
  JSON.parse
);
