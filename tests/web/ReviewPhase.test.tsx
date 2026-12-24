import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionRecord, SessionView, SimResult } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { ReviewPhase } from '../../web/src/components/ReviewPhase.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({
  RtlEditor: (p: { value: string; readOnly?: boolean; fileName?: string }) => <pre>{`${p.fileName} | ${p.readOnly ? 'read-only' : 'editable'} | ${p.value}`}</pre>,
}));

const view = {
  state: { id: 'S1', phase: 'review', rtl: { attempts: 2, passed: true, lintWarnings: ['%Warning-WIDTH'] }, followups: [] },
  problem: { meta: { topModule: 'fifo' } },
} as unknown as SessionView;
const PASS: SimResult = { status: 'pass', log: '', tests: [{ name: 'reset', passed: true }, { name: 'fill', passed: true }] };
const run = { attempt: 2, code: 'module m; endmodule', outcome: 'pass' };

const phase = (lastSim: SimResult | null) => {
  const onReviewed = vi.fn();
  render(<ReviewPhase view={view} onReviewed={onReviewed} onView={vi.fn()} setWaiting={vi.fn()} lastSim={lastSim} />);
  return onReviewed;
};

beforeEach(() => {
  vi.spyOn(api, 'record').mockResolvedValue({ whiteboard: [], rtl: [run], followups: [] } as unknown as SessionRecord);
});
afterEach(() => vi.restoreAllMocks());

it('keeps the passing code on screen, read-only', async () => {
  phase(PASS);
  expect(await screen.findByText('fifo.sv | read-only | module m; endmodule')).toBeTruthy();
});

it('shows the passing run and its lint warnings', async () => {
  phase(PASS);
  expect(screen.getByText('All 2 passed · Run 2')).toBeTruthy();
  expect(screen.getByLabelText('fill: passed')).toBeTruthy();
  await userEvent.click(screen.getByRole('tab', { name: 'Lint (1)' }));
  expect(screen.getByText('%Warning-WIDTH')).toBeTruthy();
});

it('after a reload, without the run at hand, says how many runs it took and lists the lint warnings', async () => {
  phase(null);
  await screen.findByText(/module m; endmodule/);
  expect(screen.getByText('Passed after 2 runs.')).toBeTruthy();
  expect(screen.getByText('%Warning-WIDTH')).toBeTruthy();
  expect(screen.queryByRole('tab')).toBeNull();
});

it('Get code review asks for the review once', async () => {
  const runReview = vi.spyOn(api, 'runReview').mockResolvedValue(view);
  const onReviewed = phase(PASS);
  await userEvent.click(screen.getByRole('button', { name: 'Get code review' }));
  expect(runReview).toHaveBeenCalledExactlyOnceWith('S1');
  expect(onReviewed).toHaveBeenCalledWith(view);
});

it('Check my code opens the check without waiting for anything', async () => {
  const opened = { ...view, selfGraded: true, check: { step: 'points', points: [] } } as SessionView;
  const runReview = vi.spyOn(api, 'runReview').mockResolvedValue(opened);
  const onReviewed = vi.fn();
  const onView = vi.fn();
  const setWaiting = vi.fn();
  render(<ReviewPhase view={{ ...view, selfGraded: true }} onReviewed={onReviewed} onView={onView} setWaiting={setWaiting} lastSim={PASS} />);
  await userEvent.click(screen.getByRole('button', { name: 'Check my code' }));
  expect(runReview).toHaveBeenCalledExactlyOnceWith('S1');
  expect(onView).toHaveBeenCalledWith(opened);
  expect(onReviewed).not.toHaveBeenCalled();
  expect(setWaiting).not.toHaveBeenCalledWith(true);
});

it('says so when the code cannot load, and still offers the review', async () => {
  vi.spyOn(api, 'record').mockRejectedValue(new Error('gone'));
  phase(PASS);
  expect(await screen.findByText('Your code could not be loaded: gone')).toBeTruthy();
  expect(screen.queryByText(/fifo\.sv/)).toBeNull(); // no empty editor
  expect((screen.getByRole('button', { name: 'Get code review' }) as HTMLButtonElement).disabled).toBe(false);
});

it('says so when the record has no code for the run', async () => {
  vi.spyOn(api, 'record').mockResolvedValue({ whiteboard: [], rtl: [{ attempt: 2 }], followups: [] } as unknown as SessionRecord);
  phase(PASS);
  expect(await screen.findByText('Your code could not be loaded: the file is missing')).toBeTruthy();
});
