import { render, screen } from '@testing-library/react';
import type { SessionView } from '../../shared/types.ts';
import { PhaseTimer } from '../../web/src/components/PhaseTimer.tsx';

const view = (times: Partial<SessionView['times']>): SessionView =>
  ({
    state: { phase: 'review' },
    problem: { meta: { suggestedMinutes: 30 } },
    times: {
      byPhase: { review: { activeMs: 65_000, aiWaitMs: 900_000 } },
      totalActiveMs: 125_000,
      overtime: false,
      currentPhaseStartedAt: Date.now() - 3_600_000,
      aiWaitMsInCurrentPhase: 0,
      pausedForAi: false,
      ...times,
    },
  }) as unknown as SessionView;

describe('PhaseTimer', () => {
  it("shows the server's frozen times while the session is paused for the AI", () => {
    render(<PhaseTimer view={view({ pausedForAi: true })} waiting={false} />);
    expect(screen.getByText('01:05')).toBeTruthy();
    expect(screen.getByText('02:05')).toBeTruthy();
    expect(screen.getByText('Clock paused until the AI answers')).toBeTruthy();
  });

  it('runs from the phase start when not paused', () => {
    render(<PhaseTimer view={view({ currentPhaseStartedAt: Date.now() - 10_000, aiWaitMsInCurrentPhase: 0 })} waiting={false} />);
    expect(screen.getByText('00:10')).toBeTruthy();
    expect(screen.queryByText('Clock paused until the AI answers')).toBeNull();
  });
});
