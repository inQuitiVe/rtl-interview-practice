import { averageOf, GOLD_AVERAGE } from '../../shared/scores.ts';
import type { GoldMiss, PhaseScores, SessionState, Standing } from '../../shared/types.ts';

/** A session in phase `done`, with the two things standing needs that are not stored in it. */
export interface FinishedRun { state: SessionState; scores: PhaseScores; totalActiveMs: number }

/** What keeps a finished run from gold, in the order of the GoldMiss type; empty for a gold run. */
export function goldMisses({ state, scores, totalActiveMs }: FinishedRun, suggestedMinutes: number): GoldMiss[] {
  const { whiteboard: wb, rtl, followups } = state;
  const misses: GoldMiss[] = [];
  if (!rtl.passed) misses.push('rtl-not-passed');
  if (followups.some((f) => f.gaveUp)) misses.push('followup-gave-up');
  if (totalActiveMs > suggestedMinutes * 60_000) misses.push('overtime');
  if (!wb.passed || wb.completedWithHints || wb.appealed) misses.push('whiteboard-help');
  if ((averageOf(scores) ?? 0) < GOLD_AVERAGE) misses.push('low-average');
  return misses;
}

/** The standing a problem's latest finished run gives its cell. The only place this rule is written. */
export function standingOf(run: FinishedRun | undefined, suggestedMinutes: number): Standing {
  if (!run) return 'unplaced';
  const misses = goldMisses(run, suggestedMinutes);
  if (misses.includes('rtl-not-passed') || misses.includes('followup-gave-up')) return 'hot';
  return misses.length === 0 ? 'gold' : 'placed';
}

/** When a finished session reached `done`; for a record without that event, its last event, then its start. */
export function finishedAt(state: SessionState): number {
  const done = state.events.findLast((e) => e.type === 'phase_start' && e.phase === 'done');
  return (done ?? state.events.at(-1))?.at ?? Date.parse(state.createdAt);
}
