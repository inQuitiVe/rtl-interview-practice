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
      pausedForAi: false,
      computedAt: Date.now() - 3_600_000,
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

  it('says it is the user who is checking while a check is open', () => {
    const open: SessionView = { ...view({ pausedForAi: true }), check: { step: 'questions', questions: [] } };
    render(<PhaseTimer view={open} waiting={false} />);
    expect(screen.getByText('Clock paused while you check')).toBeTruthy();
    expect(screen.queryByText('Clock paused until the AI answers')).toBeNull();
  });

  it('waits for the user, not the AI, when No AI was chosen after a failed call', () => {
    render(<PhaseTimer view={{ ...view({ pausedForAi: true }), selfGraded: true }} waiting={false} />);
    expect(screen.getByText('Clock paused until you submit again')).toBeTruthy();
    expect(screen.queryByText('Clock paused until the AI answers')).toBeNull();
  });

  it('runs on from the times the server computed when not paused', () => {
    render(<PhaseTimer view={view({ byPhase: { review: { activeMs: 0, aiWaitMs: 0 } }, computedAt: Date.now() - 10_000 })} waiting={false} />);
    expect(screen.getByText('00:10')).toBeTruthy();
    expect(screen.queryByText('Clock paused until the AI answers')).toBeNull();
  });
});
