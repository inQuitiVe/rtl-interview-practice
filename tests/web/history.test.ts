import type { PhaseKey, SessionSummary } from '../../shared/types.ts';
import { flagLabel, groupSessionsByProblem } from '../../web/src/lib/history.ts';

const S = (problemId: string, createdAt: string, totalActiveMs: number, phase: PhaseKey, flags: string[] = []): SessionSummary => ({
  id: `${createdAt}_${problemId}`, problemId, title: problemId.toUpperCase(), createdAt, phase, totalActiveMs, whiteboardRounds: 1, rtlAttempts: 1, flags,
});

describe('groupSessionsByProblem', () => {
  it('groups by problem and finds the best finished time', () => {
    const g = groupSessionsByProblem([S('a', '2026-12-04', 100_000, 'rtl'), S('a', '2026-12-01', 900_000, 'done'), S('a', '2026-12-03', 600_000, 'done')]);
    expect(g).toHaveLength(1);
    expect(g[0].sessions.map((s) => s.createdAt)).toEqual(['2026-12-01', '2026-12-03', '2026-12-04']);
    expect(g[0].bestTotalMs).toBe(600_000);
  });

  it('puts the most recently practiced problem first and leaves best unset without a finished session', () => {
    const g = groupSessionsByProblem([S('a', '2026-12-01', 900_000, 'done'), S('b', '2026-12-05', 50_000, 'whiteboard')]);
    expect(g.map((x) => x.problemId)).toEqual(['b', 'a']);
    expect(g[0].title).toBe('B');
    expect(g[0].bestTotalMs).toBeUndefined();
  });

  it('a session with a gave-up phase is not a best time', () => {
    const g = groupSessionsByProblem([S('a', '2026-12-01', 100_000, 'done', ['gave-up-rtl']), S('a', '2026-12-02', 300_000, 'done')]);
    expect(g[0].bestTotalMs).toBe(300_000);
  });

  it('labels gave-up flags', () => {
    expect(flagLabel('gave-up-rtl')).toBe('Gave up (RTL)');
    expect(flagLabel('gave-up-followup-2')).toBe('Gave up (Follow-up 2)');
  });
});
