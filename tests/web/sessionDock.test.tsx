import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { SessionView, SimResult } from '../../shared/types.ts';
import { api, ApiError } from '../../web/src/api.ts';
import { SessionPage } from '../../web/src/pages/SessionPage.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({ RtlEditor: () => null }));
// The whiteboard editor pulls in excalidraw, which does not load under jsdom.
vi.mock('../../web/src/components/WhiteboardPhase.tsx', () => ({ WhiteboardPhase: () => null }));

const view = (phase: string, attempts = 0): SessionView =>
  ({
    state: {
      id: 'S1', problemId: 'mini', phase, events: [],
      whiteboard: { round: 1, revealedPoints: [], visibleHints: [] },
      rtl: { attempts, passed: phase !== 'rtl', lintWarnings: [] },
      followups: [{ id: '01-f', type: 'code', attempts: 0, passed: false }],
    },
    problem: { meta: { id: 'mini', title: 'Mini', difficulty: 'easy', tags: [], companies: [], suggestedMinutes: 30, topModule: 'm' }, statement: '', followupCount: 1 },
    ...(phase === 'followup-0' ? { currentFollowup: { index: 0, id: '01-f', type: 'code', title: 'Almost full', prompt: 'Why?' } } : {}),
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: false, computedAt: Date.now() },
    scores: { followups: [] },
  }) as unknown as SessionView;
const FAIL: SimResult = { status: 'fail', log: '', tests: [{ name: 'fill', passed: false, cycle: 42 }] };
const PASS: SimResult = { status: 'pass', log: '', tests: [{ name: 'fill', passed: true }] };

const open = () => render(<MemoryRouter initialEntries={['/session/S1']}><Routes><Route path="/session/:id" element={<SessionPage />} /></Routes></MemoryRouter>);
const says = () => screen.getByRole('status').textContent;
const dock = async () => within(await screen.findByRole('group', { name: 'Session actions' }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, 'grader').mockResolvedValue({ current: { provider: 'claude', model: 'a' }, models: [] });
  vi.spyOn(api, 'heartbeat').mockResolvedValue({ away: false });
  vi.spyOn(api, 'record').mockResolvedValue({ whiteboard: [], rtl: [], followups: [] });
  vi.spyOn(api, 'getSession').mockResolvedValue(view('rtl'));
});
afterEach(() => vi.restoreAllMocks());

it('the dock holds the buttons of the phase, the primary one last, and the instruction', async () => {
  open();
  const d = await dock();
  expect(d.getAllByRole('button').map((b) => b.textContent!.replace(/ .*↵|Ctrl.*/, '').trim())).toEqual(['Give up', 'Reset to starter', expect.stringMatching(/^Run/)]);
  expect(says()).toMatch(/^Implement m\. A hidden testbench checks it\./);
});

it('reports a failed run, then a pass that lasts into the review', async () => {
  vi.spyOn(api, 'submitRtl').mockResolvedValueOnce({ sim: FAIL, view: view('rtl', 1) }).mockResolvedValueOnce({ sim: PASS, view: view('review', 2) });
  open();
  const d = await dock();
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toBe('1 of 1 failed. First mismatch: fill at cycle 42.'));
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toBe('All 1 passed.'));
  expect(d.getByRole('button', { name: 'Get code review' })).toBeTruthy();
});

it('a session that cannot load still leads back to the floorplan', async () => {
  vi.spyOn(api, 'getSession').mockRejectedValue(new Error('No session S1'));
  open();
  expect(await screen.findByText('No session S1')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Back to the floorplan' }).getAttribute('href')).toBe('/');
});

it('a code follow-up shows its run between the editor and the notes', async () => {
  vi.spyOn(api, 'getSession').mockResolvedValue(view('followup-0'));
  vi.spyOn(api, 'submitFollowup').mockResolvedValue({ sim: { status: 'compile_error', log: 'x.sv:3: syntax error', tests: [] }, view: view('followup-0') });
  localStorage.setItem('rtl-practice:draft:S1:followup-0', 'module m; endmodule');
  open();
  await userEvent.click((await dock()).getByRole('button', { name: 'Run testbench' }));
  const error = await screen.findByText('Compile error');
  const notes = screen.getByRole('textbox', { name: /Design notes/ });
  expect(error.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('forgets the run when another phase begins', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(api, 'submitRtl').mockResolvedValue({ sim: FAIL, view: view('rtl', 1) });
  vi.spyOn(api, 'giveUp').mockResolvedValue(view('followup-0', 1));
  open();
  const d = await dock();
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toMatch(/First mismatch/));
  await userEvent.click(d.getByRole('button', { name: 'Give up' }));
  await waitFor(() => expect(says()).toBe('Follow-up 1 of 1: Almost full'));
});

it('reports the runs of a follow-up too', async () => {
  vi.spyOn(api, 'getSession').mockResolvedValue({ ...view('followup-0', 1), currentFollowup: { index: 0, id: '01-f', type: 'code', title: 'Almost full', prompt: 'Why?', starterCode: 'module m; endmodule' } });
  vi.spyOn(api, 'submitFollowup').mockResolvedValue({ sim: FAIL, view: view('followup-0', 1) });
  open();
  await userEvent.click((await dock()).getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toBe('1 of 1 failed. First mismatch: fill at cycle 42.'));
});

it('welcomes the user back after time away, until the next action', async () => {
  vi.spyOn(api, 'heartbeat').mockResolvedValue({ away: true });
  vi.spyOn(api, 'submitRtl').mockResolvedValue({ sim: FAIL, view: view('rtl', 1) });
  open();
  const d = await dock();
  await act(async () => {}); // let React run the effect that listens
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(says()).toBe('Welcome back. The time away was not counted.'));
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toMatch(/First mismatch/));
});

it('a finished follow-up keeps its pass in the bubble, then the session moves on', async () => {
  const code = { index: 0, id: '01-f', type: 'code' as const, title: 'Almost full', prompt: 'Why?', starterCode: 'module m; endmodule' };
  const two = { ...view('followup-0', 1), currentFollowup: code };
  const next = { ...view('followup-0', 1), currentFollowup: { ...code, index: 1, title: 'Flush' } };
  two.state.followups.push({ ...two.state.followups[0], id: '02-g' });
  next.state = { ...two.state, phase: 'followup-1' };
  next.problem = { ...next.problem, followupCount: 2 };
  vi.spyOn(api, 'getSession').mockResolvedValue(two);
  vi.spyOn(api, 'submitFollowup').mockResolvedValue({ sim: PASS, view: next });
  open();
  const d = await dock();
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toBe('All 1 passed.'));
  await userEvent.click(d.getByRole('button', { name: 'Continue' }));
  expect(says()).toBe('Follow-up 2 of 2: Flush');
});

it('Continue ends the welcome too', async () => {
  vi.spyOn(api, 'getSession').mockResolvedValueOnce(view('review', 1)).mockResolvedValue(view('followup-0', 1));
  vi.spyOn(api, 'runReview').mockResolvedValue(view('followup-0', 1));
  vi.spyOn(api, 'heartbeat').mockResolvedValue({ away: true });
  open();
  const d = await dock();
  await userEvent.click(d.getByRole('button', { name: 'Get code review' }));
  const next = await d.findByRole('button', { name: 'Continue' });
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => expect(says()).toBe('Welcome back. The time away was not counted.'));
  await userEvent.click(next);
  expect(says()).toBe('Follow-up 1 of 1: Almost full');
});

it('an RTL passed in another tab leaves no failed run in the review', async () => {
  vi.spyOn(api, 'getSession').mockResolvedValueOnce(view('rtl')).mockResolvedValue(view('review', 2));
  vi.spyOn(api, 'submitRtl').mockResolvedValueOnce({ sim: FAIL, view: view('rtl', 1) }).mockRejectedValueOnce(new ApiError(409, 'The session has moved on'));
  open();
  const d = await dock();
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await waitFor(() => expect(says()).toMatch(/First mismatch/));
  await userEvent.click(d.getByRole('button', { name: 'Run testbench' }));
  await d.findByRole('button', { name: 'Get code review' });
  expect(says()).toMatch(/^Your RTL passed the testbench after 2 runs\./);
});

it('a finished self-check opens the next phase at once', async () => {
  vi.spyOn(api, 'getSession').mockResolvedValue({ ...view('review', 1), check: { step: 'points', points: [{ id: 'R1', point: 'No latches' }] } });
  vi.spyOn(api, 'finishCheck').mockResolvedValue(view('followup-0', 1));
  open();
  await userEvent.click((await dock()).getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(says()).toBe('Follow-up 1 of 1: Almost full'));
  expect(screen.queryByRole('heading', { name: /^Code review:/ })).toBeNull();
});

const AI = { provider: 'claude' as const, model: 'a', label: 'A' };
const SELF = { provider: 'self' as const, model: 'self-check', label: 'No AI (self-check)' };
const chooseNoAi = async () => {
  vi.spyOn(api, 'chooseGrader').mockResolvedValue({ current: SELF, models: [SELF, AI] });
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Grader' }), 'self:self-check');
};

it('a change of grader renames the buttons of the phase on screen', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue({ current: AI, models: [SELF, AI] });
  vi.spyOn(api, 'getSession').mockResolvedValueOnce(view('review', 1)).mockResolvedValue({ ...view('review', 1), selfGraded: true });
  open();
  const d = await dock();
  expect(d.getByRole('button', { name: 'Get code review' })).toBeTruthy();
  await chooseNoAi();
  expect(await d.findByRole('button', { name: 'Check my code' })).toBeTruthy();
});

const talk: SessionView = { ...view('followup-0'), currentFollowup: { index: 0, id: '01-f', type: 'discussion', title: 'Depth', prompt: 'Why?' } };

it('a change of grader keeps the answer being typed', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue({ current: AI, models: [SELF, AI] });
  vi.spyOn(api, 'getSession').mockResolvedValueOnce(talk).mockResolvedValue({ ...talk, selfGraded: true });
  open();
  const box = await screen.findByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement;
  await userEvent.type(box, 'Two entries');
  await chooseNoAi();
  expect(await screen.findByText('One answer, then you check it.')).toBeTruthy();
  // The same box, not a new one filled from the draft: the phase stayed mounted.
  expect(screen.getByRole('textbox', { name: 'Answer' })).toBe(box);
  expect(box.value).toBe('Two entries');
});

it('a reload that fails after a change of grader leaves the page as it was', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue({ current: AI, models: [SELF, AI] });
  const get = vi.spyOn(api, 'getSession').mockResolvedValueOnce(talk).mockRejectedValue(new Error('offline'));
  open();
  const box = await screen.findByRole('textbox', { name: 'Answer' }) as HTMLTextAreaElement;
  await userEvent.type(box, 'Two entries');
  await chooseNoAi();
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  await act(async () => {});
  expect(screen.getByRole('textbox', { name: 'Answer' })).toBe(box);
  expect(box.value).toBe('Two entries');
  expect(screen.queryByText('offline')).toBeNull();
});
