import type { WhiteboardJudgeResult, WhiteboardPoint, WhiteboardState } from '../../shared/types.ts';

export const MAX_ROUNDS = 3;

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
  const missingMust = rubric.filter((p) => p.level === 'must' && isMissing(p));
  const next: WhiteboardState = {
    ...wb,
    round,
    missingPlus: rubric.filter((p) => p.level === 'plus' && isMissing(p)).map((p) => p.id),
    observations: [...wb.observations, r.observations],
  };

  if (missingMust.length === 0) return { wb: { ...next, passed: true, visibleHints: [] }, advance: true };
  if (round < MAX_ROUNDS) {
    return { wb: { ...next, visibleHints: missingMust.map((p) => ({ pointId: p.id, text: p.hints[round - 1] })) }, advance: false };
  }
  return { wb: { ...next, visibleHints: [], revealedPoints: missingMust.map((p) => p.point), completedWithHints: true }, advance: true };
}
