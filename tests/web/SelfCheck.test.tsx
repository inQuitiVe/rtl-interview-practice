import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CheckView, SessionRecord, SessionView } from '../../shared/types.ts';
import { api, ApiError } from '../../web/src/api.ts';
import { SelfCheck } from '../../web/src/components/SelfCheck.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({
  RtlEditor: (p: { value: string; readOnly?: boolean; fileName?: string }) => <pre>{`${p.fileName} | ${p.readOnly ? 'read-only' : 'editable'} | ${p.value}`}</pre>,
}));

const view = (phase: string, check: CheckView, followupCount = 2): SessionView =>
  ({
    state: { id: 'S1', phase, whiteboard: { round: 2 }, rtl: { attempts: 1, passed: true, lintWarnings: ['%Warning-WIDTH'] }, followups: [] },
    problem: { meta: { topModule: 'fifo' }, followupCount },
    ...(phase === 'followup-1' ? { currentFollowup: { index: 1, id: '02-g', type: 'discussion', title: 'Almost full', prompt: 'Why one early?' } } : {}),
    selfGraded: true,
    check,
  }) as unknown as SessionView;
const questions = view('whiteboard', { step: 'questions', questions: ['Where does the late word go?', 'Who drives in_ready?'] });
const points = view('whiteboard', {
  step: 'points',
  points: [
    { id: 'A', point: 'Registered in_ready', level: 'must' },
    { id: 'B', point: 'One word per cycle', level: 'must' },
    { id: 'P', point: 'Compares with a FIFO', level: 'plus' },
  ],
});
const review = (followupCount?: number) => view('review', { step: 'points', points: [{ id: 'R1', point: 'No latches' }] }, followupCount);
const next = view('rtl', { step: 'questions', questions: [] });

const record = {
  whiteboard: [{ round: 1, ports: 'old ports', tradeoffs: '' }, { round: 2, ports: 'in_valid, in_ready', tradeoffs: 'skid buffer' }],
  rtl: [{ attempt: 1, code: 'module m; endmodule', outcome: 'pass' }],
  followups: [],
} as unknown as SessionRecord;

const show = (v: SessionView) => {
  const onView = vi.fn();
  return { onView, ...render(<SelfCheck view={v} onView={onView} />) };
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const boxes = () => screen.getAllByRole<HTMLInputElement>('checkbox');

beforeEach(() => {
  vi.spyOn(api, 'record').mockResolvedValue(record);
  vi.spyOn(api, 'showPoints').mockResolvedValue(points);
  vi.spyOn(api, 'revise').mockResolvedValue(next);
  vi.spyOn(api, 'finishCheck').mockResolvedValue(next);
});
afterEach(() => vi.restoreAllMocks());

it('asks the questions beside the submitted plan', async () => {
  const { onView } = show(questions);
  expect(screen.getByRole('heading', { name: 'Check your plan · round 2 of 3' })).toBeTruthy();
  expect(screen.getByText('Can your plan answer these?')).toBeTruthy();
  expect(screen.getByText('Where does the late word go?')).toBeTruthy();
  expect(screen.getByText('Who drives in_ready?')).toBeTruthy();
  expect(await screen.findByText('in_valid, in_ready')).toBeTruthy();
  expect(screen.queryByText('old ports')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  await userEvent.click(button('Show the key points'));
  expect(api.showPoints).toHaveBeenCalledWith('S1', 2);
  expect(onView).toHaveBeenCalledWith(points);
});

it('closes the check to revise the plan', async () => {
  const { onView } = show(questions);
  await userEvent.click(button('Revise my plan'));
  expect(api.revise).toHaveBeenCalledWith('S1', 2);
  expect(onView).toHaveBeenCalledWith(next);
});

it('moves to the points without loading the plan again, with working buttons and the card in view', async () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
  const { onView, rerender } = show(questions);
  await screen.findByText('in_valid, in_ready');
  await userEvent.click(button('Show the key points'));
  expect(scroll).not.toHaveBeenCalled();
  rerender(<SelfCheck view={points} onView={onView} />);
  expect(screen.getByText('in_valid, in_ready')).toBeTruthy();
  expect(api.record).toHaveBeenCalledTimes(1);
  expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  expect(button('Continue to RTL').disabled).toBe(false);
});

it('sends the ticked whiteboard points with the round', async () => {
  const { onView } = show(points);
  expect(screen.getByRole('heading', { name: 'Key points' })).toBeTruthy();
  expect(screen.getByText('Tick only what your plan really shows.')).toBeTruthy();
  const first = screen.getByRole<HTMLInputElement>('checkbox', { name: /^must\s*Registered in_ready/ });
  const second = screen.getByRole<HTMLInputElement>('checkbox', { name: /^must\s*One word per cycle/ });
  const third = screen.getByRole<HTMLInputElement>('checkbox', { name: /^plus\s*Compares with a FIFO/ });
  expect(boxes()).toEqual([first, second, third]);
  expect(boxes().map((b) => b.checked)).toEqual([false, false, false]);
  await userEvent.click(first);
  await userEvent.click(third);
  await userEvent.click(button('Continue to RTL'));
  expect(api.finishCheck).toHaveBeenCalledWith('S1', { phase: 'whiteboard', round: 2, met: ['A', 'P'] });
  expect(onView).toHaveBeenCalledWith(next);
});

it('shows the code, the lint warnings and the review points', async () => {
  show(review());
  expect(await screen.findByText('fifo.sv | read-only | module m; endmodule')).toBeTruthy();
  expect(screen.getByText('%Warning-WIDTH')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Review points' })).toBeTruthy();
  expect(screen.getByText('Tick only what your code really does.')).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'No latches' })).toBeTruthy();
  await userEvent.click(button('Continue'));
  expect(api.finishCheck).toHaveBeenCalledWith('S1', { phase: 'review', met: [] });
});

it('shows the question and the answer beside the reference points', async () => {
  show(view('followup-1', { step: 'points', points: [{ id: 'F1', point: 'Latency of the flag' }], answer: 'my answer' }));
  expect(screen.getByRole('heading', { name: 'Almost full' })).toBeTruthy();
  expect(screen.getByText('Why one early?')).toBeTruthy();
  expect(screen.getByText('Your answer')).toBeTruthy();
  expect(screen.getByText('my answer')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Reference points' })).toBeTruthy();
  expect(screen.getByText('Tick only what your answer really says.')).toBeTruthy();
  await userEvent.click(button('See summary'));
  expect(api.finishCheck).toHaveBeenCalledWith('S1', { phase: 'followup-1', met: [] });
});

it('the review button leads to the summary when there is no follow-up', () => {
  show(review(0));
  expect(button('See summary')).toBeTruthy();
});

it('a second press sends nothing', () => {
  vi.spyOn(api, 'finishCheck').mockReturnValue(new Promise(() => {}));
  show(points);
  const go = button('Continue to RTL');
  act(() => {
    fireEvent.click(go);
    fireEvent.click(go);
  });
  expect(api.finishCheck).toHaveBeenCalledTimes(1);
  expect(go.disabled).toBe(true);
});

it('a conflict reloads the session', async () => {
  const fresh = view('rtl', { step: 'questions', questions: [] });
  vi.spyOn(api, 'finishCheck').mockRejectedValue(new ApiError(409, 'This check is no longer open'));
  vi.spyOn(api, 'getSession').mockResolvedValue(fresh);
  const { onView } = show(points);
  await userEvent.click(button('Continue to RTL'));
  expect(api.getSession).toHaveBeenCalledWith('S1');
  expect(onView).toHaveBeenCalledWith(fresh);
  expect(screen.getByText('This check is no longer open')).toBeTruthy();
  expect(button('Continue to RTL').disabled).toBe(false);
});

it('says when the plan cannot be loaded, and can still be finished', async () => {
  vi.spyOn(api, 'record').mockRejectedValue(new Error('disk gone'));
  show(points);
  expect(await screen.findByText('Your plan could not be loaded: disk gone')).toBeTruthy();
  await userEvent.click(button('Continue to RTL'));
  expect(api.finishCheck).toHaveBeenCalled();
});

it('says when the record lacks the round', async () => {
  vi.spyOn(api, 'record').mockResolvedValue({ ...record, whiteboard: record.whiteboard.slice(0, 1) });
  show(questions);
  expect(await screen.findByText('Your plan could not be loaded: the round is missing')).toBeTruthy();
  expect(button('Show the key points').disabled).toBe(false);
});

it('brings the points into view when it opens on them', () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
  show(review());
  expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  expect(scroll.mock.contexts[0]).toBe(screen.getByRole('heading', { name: 'Review points' }).parentElement);
});

it('ignores the second click of a double click, but not a single click or a key press', () => {
  vi.spyOn(api, 'finishCheck').mockReturnValue(new Promise(() => {}));
  const first = show(points);
  fireEvent.click(button('Continue to RTL'), { detail: 2 });
  expect(api.finishCheck).not.toHaveBeenCalled();
  fireEvent.click(button('Continue to RTL'), { detail: 1 });
  expect(api.finishCheck).toHaveBeenCalledTimes(1);
  first.unmount();
  show(points);
  fireEvent.click(button('Continue to RTL'), { detail: 0 }); // a key press
  expect(api.finishCheck).toHaveBeenCalledTimes(2);
});

it('the buttons of the questions ignore it too', () => {
  show(questions);
  fireEvent.click(button('Revise my plan'), { detail: 2 });
  fireEvent.click(button('Show the key points'), { detail: 2 });
  expect(api.revise).not.toHaveBeenCalled();
  expect(api.showPoints).not.toHaveBeenCalled();
});

it('starts with an empty list after a reload', async () => {
  const { unmount } = show(points);
  await userEvent.click(boxes()[0]);
  expect(boxes()[0].checked).toBe(true);
  unmount();
  show(points);
  expect(boxes().map((b) => b.checked)).toEqual([false, false, false]);
});
