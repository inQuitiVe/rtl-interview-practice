import type { WhiteboardPoint, WhiteboardState } from '../../shared/types.ts';
import { applyGateResult } from '../../server/sessions/gate.ts';

const must = (id: string, hints: string[]): WhiteboardPoint => ({ id, level: 'must', point: `${id} point`, hints });
const plus = (id: string): WhiteboardPoint => ({ id, level: 'plus', point: `${id} point`, hints: ['p0', 'p1'] });
const wb0: WhiteboardState = { round: 0, passed: false, completedWithHints: false, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] };
const rubric = [must('A', ['a0', 'a1']), must('B', ['b0', 'b1']), plus('P')];
const r = (missing: string[], satisfied: string[]) => ({ missing, satisfied, observations: 'obs' });

describe('applyGateResult', () => {
  it('passes when every must point is satisfied', () => expect(applyGateResult(wb0, rubric, r([], ['A', 'B'])).advance).toBe(true));

  it('round 1 fail shows hints[0]', () => {
    const o = applyGateResult(wb0, rubric, r(['A'], ['B']));
    expect(o.advance).toBe(false);
    expect(o.wb.visibleHints).toEqual([{ pointId: 'A', text: 'a0' }]);
  });

  it('round 2 fail shows hints[1]', () => expect(applyGateResult({ ...wb0, round: 1 }, rubric, r(['A'], ['B'])).wb.visibleHints[0].text).toBe('a1'));

  it('round 3 fail reveals and advances', () => {
    const o = applyGateResult({ ...wb0, round: 2 }, rubric, r(['A'], ['B']));
    expect(o.advance).toBe(true);
    expect(o.wb).toMatchObject({ completedWithHints: true, revealedPoints: ['A point'] });
  });

  it('an omitted must point counts as missing; unknown ids are ignored', () => {
    const o = applyGateResult(wb0, rubric, r(['zzz'], ['A']));
    expect(o.advance).toBe(false);
    expect(o.wb.visibleHints.map((h) => h.pointId)).toEqual(['B']);
  });

  it('an id listed as both satisfied and missing counts as missing', () => {
    expect(applyGateResult(wb0, rubric, r(['A'], ['A', 'B'])).advance).toBe(false);
  });

  it('records the round, missing plus points, and observations every round', () => {
    const o1 = applyGateResult(wb0, rubric, r(['A'], ['B']));
    expect(o1.wb).toMatchObject({ round: 1, passed: false, missingPlus: ['P'], observations: ['obs'] });
    const o2 = applyGateResult(o1.wb, rubric, r([], ['A', 'B', 'P']));
    expect(o2.wb).toMatchObject({ round: 2, passed: true, visibleHints: [], missingPlus: [], observations: ['obs', 'obs'] });
  });
});
