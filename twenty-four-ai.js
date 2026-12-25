/*
 * 24 Point Card Game (twenty-four) — Progressive Hint Evaluation & Lv.1-6 Racing AI.
 * Simulates authentic human think times and fraction-trap mastery per difficulty level.
 * MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const Core = root.TwentyFourCore || (typeof require === 'function' ? require('./twenty-four-core.js') : null);

  // Calibrated human-like parameters for VS AI timed race (Lv.1 .. Lv.6)
  // Guaranteed strictly monotonic solve rate ↑ and think time ↓ across L1..L6.
  const LEVEL_PROFILES = Object.freeze({
    1: { name: 'Beginner', baseSolveRate: 0.72, fracSolveRate: 0.04, unsolvableRate: 0.25, minMs: 14000, maxMs: 28000, penaltyPerFew: 4500, fracExtraMs: 12000 },
    2: { name: 'Easy',     baseSolveRate: 0.84, fracSolveRate: 0.14, unsolvableRate: 0.42, minMs: 11000, maxMs: 22000, penaltyPerFew: 3500, fracExtraMs: 9500 },
    3: { name: 'Medium',   baseSolveRate: 0.92, fracSolveRate: 0.36, unsolvableRate: 0.60, minMs: 8000,  maxMs: 16500, penaltyPerFew: 2600, fracExtraMs: 7000 },
    4: { name: 'Hard',     baseSolveRate: 0.97, fracSolveRate: 0.62, unsolvableRate: 0.78, minMs: 5800,  maxMs: 12000, penaltyPerFew: 1800, fracExtraMs: 5000 },
    5: { name: 'Expert',   baseSolveRate: 0.99, fracSolveRate: 0.86, unsolvableRate: 0.92, minMs: 3800,  maxMs: 8200,  penaltyPerFew: 1200, fracExtraMs: 3200 },
    6: { name: 'Master',   baseSolveRate: 1.00, fracSolveRate: 1.00, unsolvableRate: 1.00, minMs: 2000,  maxMs: 4900,  penaltyPerFew: 600,  fracExtraMs: 1400 }
  });

  const AI_TIMEOUT_MS = 35000;

  // Compute deterministic AI race plan for a given deal and difficulty level (1..6)
  function planAiRace(values, target, level, seed) {
    const lv = Math.max(1, Math.min(6, level | 0 || 3));
    const prof = LEVEL_PROFILES[lv];
    const t = target === undefined ? 24 : target;
    const sol = Core.solve24(values, t);
    const rng = Core.makeRng(((seed || 1001) ^ (lv * 2654435761)) >>> 0);
    const uSolve = rng();
    const uTime = rng();

    const maxVal = Math.max.apply(null, values);
    const facePenalty = lv === 6 ? 0 : (maxVal >= 11 ? Math.max(0, 0.08 - lv * 0.012) : 0);

    let solveProb;
    if (!sol.solvable) {
      solveProb = prof.unsolvableRate;
    } else if (sol.requiresFraction) {
      solveProb = Math.max(0, prof.fracSolveRate - facePenalty * 0.6);
    } else {
      const scarcity = sol.integerSolutionCount === 1 ? 0.16 : sol.integerSolutionCount <= 3 ? 0.07 : 0;
      const adj = Math.max(0.05, 1 - scarcity * (1 - (lv - 1) / 5.5));
      solveProb = Math.min(1, Math.max(0, prof.baseSolveRate * adj - facePenalty));
    }

    const willSolve = uSolve < solveProb;
    const scarcityFactor = sol.solvable
      ? (sol.solutionCount === 1 ? 1.0 : sol.solutionCount <= 3 ? 0.65 : sol.solutionCount <= 9 ? 0.35 : 0.0)
      : 0.9;
    const fracAdd = sol.requiresFraction ? prof.fracExtraMs : 0;
    const rawMs = prof.minMs + uTime * (prof.maxMs - prof.minMs) + scarcityFactor * prof.penaltyPerFew + fracAdd;
    const thinkMs = willSolve ? Math.round(rawMs) : AI_TIMEOUT_MS;

    return {
      level: lv,
      willSolve,
      solvable: sol.solvable,
      requiresFraction: sol.requiresFraction,
      solutionCount: sol.solutionCount,
      thinkMs,
      revealExpr: sol.solvable ? sol.solutions[0].expr : 'NO_SOLUTION'
    };
  }

  // Build progressive non-spoiler evaluation report for current values / target
  function buildEvaluation(values, target) {
    const t = target === undefined ? 24 : target;
    const sol = Core.solve24(values, t);
    const primary = sol.solutions[0] || null;
    return {
      solvable: sol.solvable,
      solutionCount: sol.solutionCount,
      integerSolutionCount: sol.integerSolutionCount,
      fractionSolutionCount: sol.fractionSolutionCount,
      requiresFraction: sol.requiresFraction,
      difficulty: sol.difficulty,
      firstStepHint: primary ? primary.firstStep : null,
      primaryExpr: primary ? primary.expr : null,
      solutions: sol.solutions
    };
  }

  // Find matching slot pair UIDs on the live board for a first-step hint (only when 4 initial cards intact)
  function locateFirstStepSlots(slots, firstStepHint) {
    if (!firstStepHint || !Array.isArray(slots) || slots.length < 2) return null;
    const a = slots.find(s => Core.fStr(s.val) === firstStepHint.aStr);
    if (!a) return null;
    const b = slots.find(s => s.uid !== a.uid && Core.fStr(s.val) === firstStepHint.bStr);
    if (!b) return null;
    return { aUid: a.uid, bUid: b.uid, op: firstStepHint.op, text: firstStepHint.text };
  }

  const api = {
    LEVEL_PROFILES,
    AI_TIMEOUT_MS,
    planAiRace,
    buildEvaluation,
    locateFirstStepSlots
  };

  root.TwentyFourAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
