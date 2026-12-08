import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { FollowupPhase } from '../../web/src/components/FollowupPhase.tsx';
import { RtlPhase } from '../../web/src/components/RtlPhase.tsx';
import { saveDraft } from '../../web/src/lib/drafts.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let editor: any;
vi.mock('../../web/src/components/RtlEditor.tsx', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  RtlEditor: (props: any) => {
    editor = props;
    return null;
  },
}));

const view = (phase: string): SessionView =>
  ({
    state: {
      id: '2026-12-07T100000_mini', problemId: 'mini', phase, events: [],
      rtl: { attempts: 0, passed: false, lintWarnings: [] },
      followups: [{ id: '01-f', type: 'code', attempts: 0, passed: false }],
    },
    problem: { meta: { suggestedMinutes: 30, topModule: 'm' }, followupCount: 1 },
    currentFollowup: { index: 0, id: '01-f', type: 'code', title: 'Follow', prompt: 'Why?' },
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
  }) as unknown as SessionView;

const rtlView = view('rtl');
const followupView = view('followup-0');

const setPlatform = (value: string) => Object.defineProperty(navigator, 'platform', { value, configurable: true });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  delete (navigator as unknown as Record<string, unknown>).platform;
});

const renderRtl = () => render(<RtlPhase view={rtlView} onView={vi.fn()} lastSim={null} onSim={vi.fn()} />);

describe('editor shortcuts', () => {
  it('in the RTL phase the shortcut runs the testbench once, even when pressed twice', async () => {
    const submit = vi.spyOn(api, 'submitRtl').mockReturnValue(new Promise(() => {}));
    renderRtl();
    act(() => { editor.onRun(); editor.onRun(); });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('the shortcut does nothing while the code is blank', () => {
    saveDraft(rtlView.state.id, 'rtl', '   ');
    const submit = vi.spyOn(api, 'submitRtl');
    renderRtl();
    act(() => { editor.onRun(); });
    expect(submit).not.toHaveBeenCalled();
  });

  it('in a code follow-up the shortcut runs the testbench', () => {
    saveDraft(followupView.state.id, 'followup-0', 'module f; endmodule');
    const submit = vi.spyOn(api, 'submitFollowup').mockReturnValue(new Promise(() => {}));
    render(<FollowupPhase view={followupView} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
    act(() => { editor.onRun(); editor.onRun(); });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(followupView.state.id, 0, { code: 'module f; endmodule', notes: '' });
  });

  it('in the RTL phase the shortcut does nothing while Give up is in flight', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(api, 'giveUp').mockReturnValue(new Promise(() => {}));
    const submit = vi.spyOn(api, 'submitRtl');
    renderRtl();
    await userEvent.click(screen.getByRole('button', { name: 'Give up' }));
    act(() => { editor.onRun(); });
    expect(submit).not.toHaveBeenCalled();
  });

  it('in a code follow-up the shortcut does nothing while Give up is in flight', async () => {
    saveDraft(followupView.state.id, 'followup-0', 'module f; endmodule');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(api, 'giveUp').mockReturnValue(new Promise(() => {}));
    const submit = vi.spyOn(api, 'submitFollowup');
    render(<FollowupPhase view={followupView} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Give up' }));
    act(() => { editor.onRun(); });
    expect(submit).not.toHaveBeenCalled();
  });

  it('the Run button shows the shortcut for this platform and keeps its name', () => {
    setPlatform('MacIntel');
    const { unmount } = renderRtl();
    expect(screen.getByRole('button', { name: 'Run testbench' }).textContent).toContain('⌘↵');
    unmount();
    setPlatform('Win32');
    renderRtl();
    expect(screen.getByRole('button', { name: 'Run testbench' }).textContent).toContain('Ctrl+Enter');
  });
});
