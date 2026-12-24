import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionView } from '../../shared/types.ts';
import { api, ApiError } from '../../web/src/api.ts';
import { FollowupPhase } from '../../web/src/components/FollowupPhase.tsx';
import { ReviewPhase } from '../../web/src/components/ReviewPhase.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({ RtlEditor: () => null }));

const base = (phase: string): SessionView =>
  ({
    state: {
      id: '2026-12-07T100000_mini', problemId: 'mini', phase, events: [],
      rtl: { attempts: 1, passed: true, lintWarnings: [] },
      followups: [{ id: '01-d', type: 'discussion', attempts: 0, passed: false }],
    },
    problem: { meta: { suggestedMinutes: 30 }, followupCount: 1 },
    currentFollowup: { index: 0, id: '01-d', type: 'discussion', title: 'Discuss', prompt: 'Why?' },
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
  }) as unknown as SessionView;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

// After a failed AI call the server keeps the clock paused; the page reloads the session so the timer
// shows that, and only then stops waiting (no moment where the clock appears to run).
async function expectReloadBeforeWaitingEnds(onView: ReturnType<typeof vi.fn>, setWaiting: ReturnType<typeof vi.fn>, fresh: SessionView) {
  await waitFor(() => expect(onView).toHaveBeenCalledWith(fresh));
  await waitFor(() => expect(setWaiting).toHaveBeenLastCalledWith(false));
  expect(onView.mock.invocationCallOrder[0]).toBeLessThan(setWaiting.mock.invocationCallOrder.at(-1)!);
}

describe('an AI failure', () => {
  it('in the code review reloads the session before the timer stops waiting', async () => {
    const v = base('review');
    const fresh = { ...v, times: { ...v.times, pausedForAi: true } };
    vi.spyOn(api, 'runReview').mockRejectedValue(new ApiError(502, 'timeout', 'timeout'));
    vi.spyOn(api, 'getSession').mockResolvedValue(fresh);
    const onView = vi.fn();
    const setWaiting = vi.fn();
    render(<ReviewPhase view={v} onReviewed={vi.fn()} onView={onView} setWaiting={setWaiting} lastSim={null} />);
    await userEvent.click(screen.getByRole('button', { name: 'Get code review' }));
    await expectReloadBeforeWaitingEnds(onView, setWaiting, fresh);
    expect(screen.getByText(/AI review failed/)).toBeTruthy();
  });

  it('in a discussion follow-up reloads the session before the timer stops waiting', async () => {
    const v = base('followup-0');
    const fresh = { ...v, times: { ...v.times, pausedForAi: true } };
    vi.spyOn(api, 'submitFollowup').mockRejectedValue(new ApiError(502, 'timeout', 'timeout'));
    vi.spyOn(api, 'getSession').mockResolvedValue(fresh);
    const onView = vi.fn();
    const setWaiting = vi.fn();
    render(<FollowupPhase view={v} onView={onView} onFinished={vi.fn()} setWaiting={setWaiting} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Answer' }), 'Because.');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await expectReloadBeforeWaitingEnds(onView, setWaiting, fresh);
    expect(screen.getByText(/AI grading failed/)).toBeTruthy();
  });
});

describe('a discussion the user checks', () => {
  it('saves the answer without waiting for anything', async () => {
    const v: SessionView = { ...base('followup-0'), selfGraded: true };
    const next: SessionView = { ...v, check: { step: 'points', points: [] } };
    const submit = vi.spyOn(api, 'submitFollowup').mockResolvedValue({ view: next });
    const onView = vi.fn();
    const setWaiting = vi.fn();
    render(<FollowupPhase view={v} onView={onView} onFinished={vi.fn()} setWaiting={setWaiting} />);
    expect(screen.getByText('One answer, then you check it.')).toBeTruthy();
    await userEvent.type(screen.getByRole('textbox', { name: 'Answer' }), 'Because.');
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(submit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onView).toHaveBeenCalledWith(next));
    expect(setWaiting).not.toHaveBeenCalledWith(true);
  });
});
