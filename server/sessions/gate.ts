import type { WhiteboardJudgeResult, WhiteboardPoint, WhiteboardState } from '../../shared/types.ts';

export const MAX_ROUNDS = 3;

const missingOf = (rubric: WhiteboardPoint[], level: WhiteboardPoint['level'], isMissing: (p: WhiteboardPoint) => boolean) =>
  rubric.filter((p) => p.level === level && isMissing(p));

/**
 * Applies one AI gate verdict (spec §6.2). The AI only classifies ids; this decides the outcome.
 * A point counts as missing unless it is listed as satisfied and not also listed as missing;
 * ids the rubric does not know are ignored. Round N < 3 failing shows hints[N-1] for each missing
 * must point; round 3 failing reveals those points and moves on, flagged "completed with hints".
 */
export function applyGateResult(wb: WhiteboardState, rubric: WhiteboardPoint[], r: WhiteboardJudgeResult): { wb: WhiteboardState; advance: boolean } {
  const round = wb.round + 1;
  const satisfied = new Set(r.satisfied);
  const missing = new Set(r.missing);
  const isMissing = (p: WhiteboardPoint) => !satisfied.has(p.id) || missing.has(p.id);
  const missingMust = missingOf(rubric, 'must', isMissing);
  const next: WhiteboardState = {
    ...wb,
    round,
    selfChecked: undefined,
    missingPlus: missingOf(rubric, 'plus', isMissing).map((p) => p.id),
    observations: [...wb.observations, r.observations],
  };

  if (missingMust.length === 0) return { wb: { ...next, passed: true, visibleHints: [] }, advance: true };
  if (round < MAX_ROUNDS) {
    return { wb: { ...next, visibleHints: missingMust.map((p) => ({ pointId: p.id, text: p.hints[round - 1] })) }, advance: false };
  }
  return { wb: { ...next, visibleHints: [], revealedPoints: missingMust.map((p) => p.point), completedWithHints: true }, advance: true };
}

/** A whiteboard submitted for self-check: raises the round; rounds 1 and 2 put one question per must point in visibleHints. */
export function startSelfCheck(wb: WhiteboardState, rubric: WhiteboardPoint[]): { wb: WhiteboardState; step: 'questions' | 'points' } {
  const round = wb.round + 1;
  const step = round < MAX_ROUNDS ? 'questions' : 'points';
  const visibleHints = step === 'questions' ? rubric.filter((p) => p.level === 'must').map((p) => ({ pointId: p.id, text: p.hints[round - 1] })) : [];
  return { wb: { ...wb, round, selfChecked: true, visibleHints }, step };
}

/** The outcome of the ticked ids: passed, or "completed with hints" with the unticked must points. Never raises the round. */
export function applySelfCheck(wb: WhiteboardState, rubric: WhiteboardPoint[], met: string[]): WhiteboardState {
  const ticked = new Set(met);
  const isMissing = (p: WhiteboardPoint) => !ticked.has(p.id);
  const missingMust = missingOf(rubric, 'must', isMissing);
  return {
    ...wb,
    passed: missingMust.length === 0,
    completedWithHints: missingMust.length > 0,
    visibleHints: [],
    revealedPoints: missingMust.map((p) => p.point),
    missingPlus: missingOf(rubric, 'plus', isMissing).map((p) => p.id),
  };
}
