import type { PhaseScores, Rubric, SessionState } from '../../shared/types.ts';

/** Testbench attempts → 1–5: 1→5, 2→4, 3–4→3, 5–7→2, 8+→1. */
export function attemptsScore(attempts: number): number {
  if (attempts <= 1) return 5;
  if (attempts === 2) return 4;
  if (attempts <= 4) return 3;
  if (attempts <= 7) return 2;
  return 1;
}

/** Share of rubric points met → 1–5; a list with no points has nothing to miss. */
export function shareScore(met: number, total: number): number {
  return total === 0 ? 5 : Math.round(1 + (4 * met) / total);
}

const ROUND_BASE: Record<number, number> = { 1: 5, 2: 4, 3: 3 };

/**
 * Per-phase 1–5 scores (spec §6.9). A phase that has not finished has no score.
 * Whiteboard: passing round 1/2/3 → 5/4/3 (an appeal keeps the base of its round), completed with
 * hints → 1; then −1 (floor 1) if more than half of the plus points were missed.
 */
export function scorePhases(s: SessionState, rubric: Rubric): PhaseScores {
  const wb = s.whiteboard;
  let whiteboard: number | undefined;
  if (wb.completedWithHints || wb.passed) {
    whiteboard = wb.completedWithHints ? 1 : (ROUND_BASE[wb.round] ?? 3);
    const plusIds = rubric.whiteboard.filter((w) => w.level === 'plus').map((w) => w.id);
    const missed = plusIds.filter((id) => wb.missingPlus.includes(id)).length;
    if (plusIds.length > 0 && missed > plusIds.length / 2) whiteboard = Math.max(1, whiteboard - 1);
  }
  return {
    whiteboard,
    rtl: s.rtl.passed ? attemptsScore(s.rtl.attempts) : undefined,
    review: s.review?.score,
    followups: s.followups.map((f) => (f.type === 'code' ? (f.passed ? attemptsScore(f.attempts) : undefined) : f.score)),
  };
}
