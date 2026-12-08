import type { PhaseScores, ReviewPick, ReviewReason, SessionState, TodayPicks } from '../../shared/types.ts';

export interface ProblemRecord { problemId: string; latest?: { state: SessionState; scores: PhaseScores } }

/** 'YYYY-MM-DD' of `ms` in the local time of the machine running the server. */
export function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** FNV-1a, 32 bit. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** 0 = RTL not passed, 1 = a follow-up given up, 2 = whiteboard needed help, 3 = judged by scores alone. */
function categoryOf(state: SessionState): { category: number; reason: ReviewReason } {
  if (!state.rtl.passed) return { category: 0, reason: state.rtl.gaveUp ? 'rtl-gave-up' : 'rtl-not-passed' };
  if (state.followups.some((f) => f.gaveUp)) return { category: 1, reason: 'followup-gave-up' };
  if (state.whiteboard.completedWithHints || state.whiteboard.appealed) return { category: 2, reason: 'whiteboard-help' };
  return { category: 3, reason: 'scores' };
}

function averageOf(scores: PhaseScores): number | undefined {
  const nums = [scores.whiteboard, scores.rtl, scores.review, ...scores.followups].filter((n): n is number => typeof n === 'number');
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : undefined;
}

/** One never-tried problem (fixed for the local day) and the weakest last result not practiced today. */
export function pickToday(records: ProblemRecord[], now: number): TodayPicks {
  const today = localDay(now);
  const picks: TodayPicks = {};

  // Rendezvous hashing: each id has a fixed per-day rank, so starting another problem never moves the pick.
  const fresh = records.filter((r) => !r.latest).map((r) => ({ id: r.problemId, rank: fnv1a(`${today}|${r.problemId}`) }));
  fresh.sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (fresh.length) picks.newProblemId = fresh[0].id;

  const candidates = records.flatMap((r) => {
    if (!r.latest || localDay(Date.parse(r.latest.state.createdAt)) === today) return [];
    const { category, reason } = categoryOf(r.latest.state);
    return [{ problemId: r.problemId, category, reason, createdAt: r.latest.state.createdAt, averageScore: averageOf(r.latest.scores) }];
  });
  candidates.sort((a, b) =>
    a.category - b.category
    || (a.category === 3 ? (a.averageScore ?? Infinity) - (b.averageScore ?? Infinity) : 0)
    || Date.parse(a.createdAt) - Date.parse(b.createdAt)
    || (a.problemId < b.problemId ? -1 : a.problemId > b.problemId ? 1 : 0));
  const first = candidates[0];
  if (first) {
    const review: ReviewPick = { problemId: first.problemId, reason: first.reason, lastPracticedAt: first.createdAt };
    if (first.averageScore !== undefined) review.averageScore = first.averageScore;
    picks.review = review;
  }
  return picks;
}
