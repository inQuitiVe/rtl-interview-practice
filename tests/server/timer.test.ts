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
    expect(computeTimes([], 50_000)).toEqual({ byPhase: {}, totalActiveMs: 0, aiOpen: false });
  });

  it('a phase change closes an AI interval left open by a failed call', () => {
    const t = computeTimes(
      [
        { at: 0, type: 'phase_start', phase: 'whiteboard' },
        { at: 10_000, type: 'ai_start', phase: 'whiteboard' },
        { at: 20_000, type: 'phase_start', phase: 'rtl' },
      ],
      50_000,
    );
    expect(t.byPhase.whiteboard).toEqual({ activeMs: 10_000, aiWaitMs: 10_000 });
    expect(t.byPhase.rtl).toEqual({ activeMs: 30_000, aiWaitMs: 0 });
    expect(t.aiOpen).toBe(false);
  });

  it('reports whether an AI interval is still open', () => {
    const started: TimerEvent[] = [{ at: 0, type: 'phase_start', phase: 'review' }, { at: 1_000, type: 'ai_start', phase: 'review' }];
    expect(computeTimes(started, 5_000).aiOpen).toBe(true);
    expect(computeTimes([...started, { at: 2_000, type: 'ai_end', phase: 'review' }], 5_000).aiOpen).toBe(false);
  });

  it('away time counts as neither active time nor AI wait', () => {
    const ev: TimerEvent[] = [{ at: 0, type: 'phase_start', phase: 'whiteboard' }, { at: 100, type: 'ai_start', phase: 'whiteboard' }];
    expect(computeTimes(ev, 1_000, [{ from: 400, to: 900 }]).byPhase.whiteboard).toEqual({ activeMs: 100, aiWaitMs: 400 });
  });

  it('an away interval across a phase change is cut from both phases', () => {
    const ev: TimerEvent[] = [{ at: 0, type: 'phase_start', phase: 'whiteboard' }, { at: 1_000, type: 'phase_start', phase: 'rtl' }];
    expect(computeTimes(ev, 3_000, [{ from: 600, to: 1_500 }]).byPhase).toEqual({
      whiteboard: { activeMs: 600, aiWaitMs: 0 },
      rtl: { activeMs: 1_500, aiWaitMs: 0 },
    });
  });
});
