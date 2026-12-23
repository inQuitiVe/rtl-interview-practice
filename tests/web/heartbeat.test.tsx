import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { SessionPage } from '../../web/src/pages/SessionPage.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({ RtlEditor: () => null }));
// The whiteboard pulls in excalidraw, which does not load under jsdom; this page is in its RTL phase.
vi.mock('../../web/src/components/WhiteboardPhase.tsx', () => ({ WhiteboardPhase: () => null }));

const rtlView = {
  state: {
    id: 'S1', problemId: 'mini', phase: 'rtl', events: [],
    whiteboard: { revealedPoints: [] },
    rtl: { attempts: 0, passed: false, lintWarnings: [] },
    followups: [],
  },
  problem: { meta: { id: 'mini', title: 'Mini', difficulty: 'easy', tags: [], companies: [], suggestedMinutes: 30, topModule: 'm' }, statement: '', followupCount: 0, starterCode: '' },
  times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
  scores: { followups: [] },
} as unknown as SessionView;

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/session/:id" element={<SessionPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('session page heartbeat', () => {
  it('sends a heartbeat every 30 seconds and reloads the view after time away', async () => {
    const get = vi.spyOn(api, 'getSession').mockResolvedValue(rtlView);
    const beat = vi.spyOn(api, 'heartbeat').mockResolvedValueOnce({ away: false }).mockResolvedValueOnce({ away: true });
    renderAt('/session/S1');
    await screen.findByRole('button', { name: 'Run testbench' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(beat).toHaveBeenCalledWith('S1');
    expect(get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('sends a heartbeat at once when the page becomes visible again', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(rtlView);
    const beat = vi.spyOn(api, 'heartbeat').mockResolvedValue({ away: false });
    renderAt('/session/S1');
    await screen.findByRole('button', { name: 'Run testbench' });
    await act(async () => {}); // the button can be on screen before React has run the effect that listens
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(beat).toHaveBeenCalledTimes(1);
  });

  it('a failed heartbeat changes nothing on the page', async () => {
    vi.spyOn(api, 'getSession').mockResolvedValue(rtlView);
    vi.spyOn(api, 'heartbeat').mockRejectedValue(new Error('offline'));
    renderAt('/session/S1');
    await screen.findByRole('button', { name: 'Run testbench' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(screen.queryByText('offline')).toBeNull();
  });

  it('ignores a heartbeat answer that arrives after the page unmounted', async () => {
    const get = vi.spyOn(api, 'getSession').mockResolvedValue(rtlView);
    let answer: (r: { away: boolean }) => void = () => {};
    const beat = vi.spyOn(api, 'heartbeat').mockReturnValue(new Promise((res) => (answer = res)));
    const { unmount } = renderAt('/session/S1');
    await screen.findByRole('button', { name: 'Run testbench' });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(beat).toHaveBeenCalledTimes(1);
    unmount();
    answer({ away: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
