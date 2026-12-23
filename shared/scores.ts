import type { PhaseScores } from './types.ts';

/** The average phase score a gold run needs. */
export const GOLD_AVERAGE = 4;

/** The mean of the phase scores that exist; undefined when no phase has one. */
export function averageOf(scores: PhaseScores): number | undefined {
  const nums = [scores.whiteboard, scores.rtl, scores.review, ...scores.followups].filter((n): n is number => typeof n === 'number');
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : undefined;
}
