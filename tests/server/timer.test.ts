import type { TimerEvent } from '../../shared/types.ts';
import { computeTimes } from '../../server/sessions/timer.ts';

describe('computeTimes', () => {
  it('excludes AI wait and splits phases', () => {
    const ev: TimerEvent[] = [
      { at: 0, type: 'phase_start', phase: 'whiteboard' },
      { at: 60_000, type: 'ai_start', phase: 'whiteboard' },
      { at: 90_000, type: 'ai_end', phase: 'whiteboard' },
      { at: 120_000, type: 'phase_start', phase: 'rtl' },
    ];
    const t = computeTimes(ev, 200_000);
    expect(t.byPhase.whiteboard).toEqual({ activeMs: 90_000, aiWaitMs: 30_000 });
    expect(t.byPhase.rtl).toEqual({ activeMs: 80_000, aiWaitMs: 0 });
    expect(t.totalActiveMs).toBe(170_000);
  });

  it('an open AI interval counts as wait', () => {
    const t = computeTimes([{ at: 0, type: 'phase_start', phase: 'rtl' }, { at: 10_000, type: 'ai_start', phase: 'rtl' }], 25_000);
    expect(t.byPhase.rtl).toEqual({ activeMs: 10_000, aiWaitMs: 15_000 });
  });

  it('stops counting once the session is done', () => {
    const t = computeTimes([{ at: 0, type: 'phase_start', phase: 'followup-0' }, { at: 5_000, type: 'phase_start', phase: 'done' }], 999_000);
    expect(t.byPhase['followup-0']).toEqual({ activeMs: 5_000, aiWaitMs: 0 });
    expect(t.byPhase.done).toBeUndefined();
    expect(t.totalActiveMs).toBe(5_000);
  });

  it('counts nothing before the first phase starts', () => {
    expect(computeTimes([], 50_000)).toEqual({ byPhase: {}, totalActiveMs: 0 });
  });
});
