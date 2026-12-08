import type { SessionSummary } from '../../../shared/types.ts';

export interface ProblemHistory { problemId: string; title: string; sessions: SessionSummary[]; bestTotalMs?: number }

const byCreated = (a: SessionSummary, b: SessionSummary) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

/** Sessions grouped per problem, oldest first within a group; the most recently practiced problem comes first. Best time counts finished sessions without a gave-up phase only. */
export function groupSessionsByProblem(list: SessionSummary[]): ProblemHistory[] {
  const byProblem = new Map<string, SessionSummary[]>();
  for (const s of list) byProblem.set(s.problemId, [...(byProblem.get(s.problemId) ?? []), s]);
  const groups = [...byProblem].map(([problemId, all]): ProblemHistory => {
    const sessions = [...all].sort(byCreated);
    const finished = sessions.filter((s) => s.phase === 'done' && !s.flags.some((f) => f.startsWith('gave-up-'))).map((s) => s.totalActiveMs);
    return { problemId, title: sessions[sessions.length - 1].title, sessions, bestTotalMs: finished.length ? Math.min(...finished) : undefined };
  });
  const latest = (g: ProblemHistory) => g.sessions[g.sessions.length - 1];
  return groups.sort((a, b) => byCreated(latest(b), latest(a)));
}

const FLAG_LABELS: Record<string, string> = { 'completed-with-hints': 'Completed with hints', appealed: 'Appealed', overtime: 'Overtime', 'gave-up-rtl': 'Gave up (RTL)' };
export const flagLabel = (flag: string): string => {
  const followup = /^gave-up-followup-(\d+)$/.exec(flag);
  if (followup) return `Gave up (Follow-up ${followup[1]})`;
  return FLAG_LABELS[flag] ?? flag;
};
