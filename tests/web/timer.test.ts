import type { SessionView } from '../../shared/types.ts';
import { formatElapsed, liveElapsedMs, liveTotalMs } from '../../web/src/lib/timer.ts';

const view = (phase: string, times: Partial<SessionView['times']>): SessionView =>
  ({ state: { phase }, times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0, ...times } }) as unknown as SessionView;

describe('timer helpers', () => {
  it('formats elapsed time', () => {
    expect(formatElapsed(125_000)).toBe('02:05');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
  });

  it('never shows negative time', () => {
    expect(formatElapsed(-5)).toBe('00:00');
  });

  it('live phase time is the server active time plus the time since it was computed', () => {
    const v = view('rtl', { byPhase: { rtl: { activeMs: 5_000, aiWaitMs: 70_000 } }, totalActiveMs: 65_000, computedAt: 100_000 });
    expect(liveElapsedMs(v, 103_000)).toBe(8_000);
    expect(liveTotalMs(v, 103_000)).toBe(68_000);
  });

  it('never counts back when the browser clock is behind the server', () => {
    const v = view('rtl', { byPhase: { rtl: { activeMs: 5_000, aiWaitMs: 0 } }, totalActiveMs: 5_000, computedAt: 100_000 });
    expect(liveElapsedMs(v, 99_000)).toBe(5_000);
    expect(liveTotalMs(v, 99_000)).toBe(5_000);
  });
});
