import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { FollowupPhase } from '../../web/src/components/FollowupPhase.tsx';
import { RtlPhase } from '../../web/src/components/RtlPhase.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({ RtlEditor: () => null }));

const view = (phase: string, followupType: 'code' | 'discussion'): SessionView =>
  ({
    state: {
      id: '2026-12-07T100000_mini', problemId: 'mini', phase, events: [],
      rtl: { attempts: 1, passed: false, lintWarnings: [] },
      followups: [{ id: '01-f', type: followupType, attempts: 0, passed: false }],
    },
    problem: { meta: { suggestedMinutes: 30, topModule: 'm' }, followupCount: 1 },
    currentFollowup: { index: 0, id: '01-f', type: followupType, title: 'Follow', prompt: 'Why?' },
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
  }) as unknown as SessionView;

const rtlView = view('rtl', 'code');
const nextView = view('followup-0', 'code');
const codeFollowupView = view('followup-0', 'code');
const discussionView = view('followup-0', 'discussion');

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Give up', () => {
  it('asks first and sends nothing when cancelled', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const giveUp = vi.spyOn(api, 'giveUp');
    render(<RtlPhase view={rtlView} onView={vi.fn()} lastSim={null} onSim={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Give up' }));
    expect(giveUp).not.toHaveBeenCalled();
  });

  it('after confirming hands the next view to the page', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const giveUp = vi.spyOn(api, 'giveUp').mockResolvedValue(nextView);
    const onView = vi.fn();
    render(<RtlPhase view={rtlView} onView={onView} lastSim={null} onSim={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Give up' }));
    await waitFor(() => expect(onView).toHaveBeenCalledWith(nextView));
    expect(giveUp).toHaveBeenCalledWith('2026-12-07T100000_mini', 'rtl');
    expect(confirm).toHaveBeenCalledWith('Give up on the RTL? It is recorded as not passed, the code review is skipped, and the session moves on.');
  });

  it('a code follow-up gives up its own phase', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const giveUp = vi.spyOn(api, 'giveUp').mockResolvedValue(nextView);
    render(<FollowupPhase view={codeFollowupView} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Give up' }));
    await waitFor(() => expect(giveUp).toHaveBeenCalledWith('2026-12-07T100000_mini', 'followup-0'));
  });

  it('a code follow-up offers Give up; a discussion follow-up does not', () => {
    const { unmount } = render(<FollowupPhase view={codeFollowupView} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Give up' })).toBeTruthy();
    unmount();
    render(<FollowupPhase view={discussionView} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Give up' })).toBeNull();
  });
});
