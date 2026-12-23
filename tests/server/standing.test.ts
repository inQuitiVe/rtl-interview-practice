import type { PhaseScores, SessionState } from '../../shared/types.ts';
import { finishedAt, goldMisses, standingOf, type FinishedRun } from '../../server/sessions/standing.ts';

interface RunOpts {
  totalActiveMs?: number; scores?: PhaseScores; appealed?: boolean; completedWithHints?: boolean;
  rtlPassed?: boolean; rtlGaveUp?: boolean; followupGaveUp?: boolean;
}

/** A finished run of a 10-minute problem. The defaults are a gold run; each option adds one weak spot. */
function run(o: RunOpts = {}): FinishedRun {
  const state: SessionState = {
    id: 's', problemId: 'p', createdAt: '2026-12-07T10:00:00.000Z', phase: 'done', events: [],
    whiteboard: {
      round: 1, passed: !o.completedWithHints, completedWithHints: !!o.completedWithHints, appealed: !!o.appealed,
      visibleHints: [], revealedPoints: [], missingPlus: [], observations: [],
    },
    rtl: { attempts: 1, passed: o.rtlPassed !== false, lintWarnings: [], gaveUp: o.rtlGaveUp },
    followups: o.followupGaveUp ? [{ id: 'f', type: 'code', attempts: 1, passed: false, gaveUp: true }] : [],
  };
  return { state, scores: o.scores ?? { whiteboard: 5, rtl: 5, review: 4, followups: [] }, totalActiveMs: o.totalActiveMs ?? 9 * 60_000 };
}

describe('standing', () => {
  it('no finished run is not placed', () => expect(standingOf(undefined, 10)).toBe('unplaced'));

  it('a clean run within the time is gold', () => {
    expect(goldMisses(run(), 10)).toEqual([]);
    expect(standingOf(run(), 10)).toBe('gold');
  });

  it('a run that takes exactly the suggested time is not overtime', () => expect(standingOf(run({ totalActiveMs: 600_000 }), 10)).toBe('gold'));

  it('one millisecond over is placed', () => {
    expect(goldMisses(run({ totalActiveMs: 600_001 }), 10)).toEqual(['overtime']);
    expect(standingOf(run({ totalActiveMs: 600_001 }), 10)).toBe('placed');
  });

  it('an appeal or revealed points keep the cell from gold', () => {
    expect(standingOf(run({ appealed: true }), 10)).toBe('placed');
    expect(goldMisses(run({ completedWithHints: true }), 10)).toEqual(['whiteboard-help']);
  });

  it('an average under 4.0 is placed', () => {
    expect(goldMisses(run({ scores: { whiteboard: 5, rtl: 3, review: 3, followups: [] } }), 10)).toEqual(['low-average']);
    expect(goldMisses(run({ scores: { whiteboard: 4, rtl: 4, review: 4, followups: [] } }), 10)).toEqual([]); // 4.0 is enough
  });

  it('RTL not passed is hot, given up or not', () => {
    expect(standingOf(run({ rtlPassed: false }), 10)).toBe('hot');
    expect(standingOf(run({ rtlPassed: false, rtlGaveUp: true }), 10)).toBe('hot');
  });

  it('a follow-up given up is hot even when the RTL passed', () => expect(standingOf(run({ followupGaveUp: true }), 10)).toBe('hot'));

  it('lists every miss in a fixed order', () =>
    expect(goldMisses(run({ rtlPassed: false, followupGaveUp: true, totalActiveMs: 700_000, appealed: true, scores: { followups: [] } }), 10))
      .toEqual(['rtl-not-passed', 'followup-gave-up', 'overtime', 'whiteboard-help', 'low-average']));

  it('finishedAt reads the done event, then the last event, then the start', () => {
    const { state } = run();
    const events: SessionState['events'] = [{ at: 1000, type: 'phase_start', phase: 'whiteboard' }, { at: 2000, type: 'phase_start', phase: 'done' }];
    expect(finishedAt({ ...state, events: [...events, { at: 3000, type: 'ai_end', phase: 'done' }] })).toBe(2000);
    expect(finishedAt({ ...state, events: events.slice(0, 1) })).toBe(1000);
    expect(finishedAt(state)).toBe(Date.parse('2026-12-07T10:00:00.000Z'));
  });
});
