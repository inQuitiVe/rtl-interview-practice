import type { SessionView } from '../../shared/types.ts';
import { formatElapsed, liveElapsedMs } from '../../web/src/lib/timer.ts';

const view = (t: Partial<SessionView['times']>): SessionView =>
  ({ times: { byPhase: {}, totalActiveMs: 0, overtime: false, currentPhaseStartedAt: 0, aiWaitMsInCurrentPhase: 0, ...t } }) as SessionView;

describe('timer helpers', () => {
  it('formats and excludes AI wait', () => {
    expect(formatElapsed(125_000)).toBe('02:05');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
    expect(liveElapsedMs(view({ currentPhaseStartedAt: 1000, aiWaitMsInCurrentPhase: 500 }), 11_000)).toBe(9_500);
  });

  it('never shows negative time', () => {
    expect(formatElapsed(-5)).toBe('00:00');
    expect(liveElapsedMs(view({ currentPhaseStartedAt: 20_000 }), 10_000)).toBe(0);
  });
});

describe('liveTotalMs', () => {
  it('adds the live current phase to the finished phases', async () => {
    const { liveTotalMs } = await import('../../web/src/lib/timer.ts');
    const v = {
      state: { phase: 'rtl' },
      times: { byPhase: { whiteboard: { activeMs: 60_000, aiWaitMs: 0 }, rtl: { activeMs: 5_000, aiWaitMs: 0 } }, totalActiveMs: 65_000, overtime: false, currentPhaseStartedAt: 100_000, aiWaitMsInCurrentPhase: 0 },
    } as unknown as SessionView;
    expect(liveTotalMs(v, 120_000)).toBe(80_000);
  });
});
