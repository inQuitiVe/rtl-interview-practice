import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { FollowupPhase } from '../../web/src/components/FollowupPhase.tsx';
import { RtlPhase } from '../../web/src/components/RtlPhase.tsx';
import { loadDraft, saveDraft } from '../../web/src/lib/drafts.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let editor: any;
vi.mock('../../web/src/components/RtlEditor.tsx', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  RtlEditor: (props: any) => {
    editor = props;
    return null;
  },
}));

const ID = '2026-12-07T100000_mini';
const SKELETON = 'module m (\n  // copy the interface from the problem statement\n);\n\nendmodule\n';
const CONFIRM_TEXT = 'Replace your code with the starter? The code in the editor now will be lost.';

const view = (phase: string, starterCode?: string): SessionView =>
  ({
    state: {
      id: ID, problemId: 'mini', phase, events: [],
      rtl: { attempts: 0, passed: false, lintWarnings: [] },
      followups: [{ id: '01-f', type: 'code', attempts: 0, passed: false }],
    },
    problem: { meta: { suggestedMinutes: 30, topModule: 'm' }, followupCount: 1 },
    currentFollowup: { index: 0, id: '01-f', type: 'code', title: 'Follow', prompt: 'Why?', ...(starterCode !== undefined ? { starterCode } : {}) },
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: 0 },
  }) as unknown as SessionView;

const renderRtl = () => render(<RtlPhase view={view('rtl')} onView={vi.fn()} lastSim={null} onSim={vi.fn()} />);
const renderFollowup = (starterCode?: string) =>
  render(<FollowupPhase view={view('followup-0', starterCode)} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
const reset = () => userEvent.click(screen.getByRole('button', { name: 'Reset to starter' }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('Reset to starter', () => {
  it('asks first and changes nothing when cancelled', async () => {
    saveDraft(ID, 'rtl', 'module m; wire x; endmodule');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderRtl();
    await reset();
    expect(editor.value).toBe('module m; wire x; endmodule');
    expect(loadDraft(ID, 'rtl')).toBe('module m; wire x; endmodule');
  });

  it('after confirming, the RTL editor and its saved draft become the skeleton', async () => {
    saveDraft(ID, 'rtl', 'module m; wire x; endmodule');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderRtl();
    await reset();
    expect(confirm).toHaveBeenCalledWith(CONFIRM_TEXT);
    expect(editor.value).toBe(SKELETON);
    expect(loadDraft(ID, 'rtl')).toBe(SKELETON);
  });

  it('a code follow-up resets to the code it opened with', async () => {
    saveDraft(ID, 'followup-0', 'changed');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderFollowup('module f; endmodule');
    await reset();
    expect(editor.value).toBe('module f; endmodule');
    expect(loadDraft(ID, 'followup-0')).toBe('module f; endmodule');
  });

  it('a code follow-up that opened empty resets to empty', async () => {
    saveDraft(ID, 'followup-0', 'changed');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderFollowup();
    await reset();
    expect(editor.value).toBe('');
    expect(loadDraft(ID, 'followup-0')).toBe('');
  });

  it('a follow-up reset leaves the design notes draft alone', async () => {
    saveDraft(ID, 'followup-0', 'changed');
    saveDraft(ID, 'followup-0-notes', 'my notes');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderFollowup('module f; endmodule');
    await reset();
    expect(loadDraft(ID, 'followup-0-notes')).toBe('my notes');
  });

  it('Reset is disabled while a run is in progress', async () => {
    vi.spyOn(api, 'submitRtl').mockReturnValue(new Promise(() => {}));
    renderRtl();
    await userEvent.click(screen.getByRole('button', { name: 'Run testbench' }));
    expect((screen.getByRole('button', { name: 'Reset to starter' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
