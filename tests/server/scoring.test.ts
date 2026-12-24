import type { Rubric, SessionState, WhiteboardState } from '../../shared/types.ts';
import { scorePhases, shareScore } from '../../server/sessions/scoring.ts';

const must = (id: string) => ({ id, level: 'must' as const, point: `${id} point`, hints: ['h0', 'h1'] });
const plus = (id: string) => ({ id, level: 'plus' as const, point: `${id} point`, hints: ['h0', 'h1'] });
const rubric: Rubric = { whiteboard: [must('A'), plus('P1'), plus('P2'), plus('P3')], code_review: [] };
const wb: WhiteboardState = { round: 1, passed: true, completedWithHints: false, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] };
const stateWith = (p: Partial<SessionState>): SessionState => ({
  id: 's', problemId: 'p', createdAt: '', phase: 'done', events: [], whiteboard: wb,
  rtl: { attempts: 0, passed: false, lintWarnings: [] }, followups: [], ...p,
});

describe('scorePhases', () => {
  it.each([[1, 5], [2, 4], [4, 3], [7, 2], [9, 1]])('rtl attempts %i -> %i', (n, score) =>
    expect(scorePhases(stateWith({ rtl: { attempts: n, passed: true, lintWarnings: [] } }), rubric).rtl).toBe(score));

  it('revealed whiteboard scores 1', () =>
    expect(scorePhases(stateWith({ whiteboard: { ...wb, round: 3, passed: false, completedWithHints: true } }), rubric).whiteboard).toBe(1));

  it.each([[1, 5], [2, 4], [3, 3]])('whiteboard passed in round %i -> %i', (round, score) =>
    expect(scorePhases(stateWith({ whiteboard: { ...wb, round } }), rubric).whiteboard).toBe(score));

  it('an appeal keeps the base of its round', () =>
    expect(scorePhases(stateWith({ whiteboard: { ...wb, round: 2, appealed: true } }), rubric).whiteboard).toBe(4));

  it('loses a point when more than half the plus points are missing, never below 1', () => {
    expect(scorePhases(stateWith({ whiteboard: { ...wb, missingPlus: ['P1'] } }), rubric).whiteboard).toBe(5);
    expect(scorePhases(stateWith({ whiteboard: { ...wb, missingPlus: ['P1', 'P2'] } }), rubric).whiteboard).toBe(4);
    expect(scorePhases(stateWith({ whiteboard: { ...wb, round: 3, passed: false, completedWithHints: true, missingPlus: ['P1', 'P2', 'P3'] } }), rubric).whiteboard).toBe(1);
  });

  it('unfinished phases have no score; review and follow-ups map as specified', () => {
    const s = scorePhases(
      stateWith({
        whiteboard: { ...wb, round: 1, passed: false },
        review: { score: 4, comments: '', met: [], unmet: [] },
        followups: [
          { id: 'a', type: 'code', attempts: 2, passed: true },
          { id: 'b', type: 'discussion', attempts: 1, passed: true, score: 3 },
          { id: 'c', type: 'code', attempts: 3, passed: false },
        ],
      }),
      rubric,
    );
    expect(s).toEqual({ whiteboard: undefined, rtl: undefined, review: 4, followups: [4, 3, undefined] });
  });
});

it.each([[0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 4], [4, 4, 5], [3, 5, 3], [4, 5, 4], [1, 3, 2], [2, 3, 4], [1, 2, 3], [0, 0, 5]])(
  'shareScore %i of %i -> %i', (met, total, score) => expect(shareScore(met, total)).toBe(score));
