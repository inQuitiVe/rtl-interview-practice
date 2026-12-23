import type { GoldMiss, SessionSummary, SessionView, Standing } from '../../shared/types.ts';

/** The finished run of the spec's §13: 28:01 of 30 minutes, scores 4, 4, 4 and 2, passed on an appeal. As the page gets it: JSON turns a missing follow-up score into null. */
export function finishedView(over: { standing?: Standing; misses?: GoldMiss[]; state?: object; scores?: SessionView['scores']; totalMs?: number } = {}): SessionView {
  const time = (activeMs: number, aiWaitMs = 0) => ({ activeMs, aiWaitMs });
  const view = {
    state: {
      id: 'S1', problemId: 'rr', createdAt: new Date(2026, 11, 13, 20).toISOString(), phase: 'done', events: [],
      whiteboard: { round: 1, passed: true, completedWithHints: false, appealed: true, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] },
      rtl: { attempts: 2, passed: true, lintWarnings: [] },
      review: { score: 4, comments: 'Clear.', met: [], unmet: [] },
      followups: [{ id: '01-w', type: 'discussion', attempts: 1, passed: true, score: 2 }],
      ...over.state,
    },
    problem: { meta: { id: 'rr', title: 'Round-Robin Arbiter', difficulty: 'medium', tags: [], companies: [], suggestedMinutes: 30, topModule: 'rr', block: 'arb', mark: 'RR' }, statement: '', followupCount: 1 },
    times: {
      byPhase: { whiteboard: time(776_000, 20_000), rtl: time(298_000), review: time(4_000, 10_000), 'followup-0': time(603_000, 8_000) },
      totalActiveMs: over.totalMs ?? 1_681_000, overtime: false, pausedForAi: false, computedAt: 0,
    },
    scores: over.scores ?? { whiteboard: 4, rtl: 4, review: 4, followups: [2] },
    result: { standing: over.standing ?? 'placed', goldMisses: over.misses ?? ['whiteboard-help', 'low-average'] },
  };
  return JSON.parse(JSON.stringify(view)) as SessionView;
}

/** One line of the session list; `day` is a day of December 2026. */
export const run = (id: string, day: number, totalActiveMs: number, over: Partial<SessionSummary> = {}): SessionSummary => ({
  id, problemId: 'rr', title: 'Round-Robin Arbiter', createdAt: new Date(2026, 11, day, 20).toISOString(), phase: 'done',
  totalActiveMs, whiteboardRounds: 1, rtlAttempts: 2, flags: [], ...over,
});
