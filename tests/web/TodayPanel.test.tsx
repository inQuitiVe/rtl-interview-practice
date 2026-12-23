import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProblemSummary, ReviewPick, TodayPicks } from '../../shared/types.ts';
import { TodayPanel } from '../../web/src/components/TodayPanel.tsx';
import { summary } from './fixtures.ts';

const LFSR = summary('lfsr', 'LFSR');
const LAST = new Date(2026, 11, 0, 9).toISOString();
const FIFO = summary('fifo', 'Synchronous FIFO', { attempts: 2, finishedSessions: 1, standing: 'hot', lastPracticedAt: LAST });
const HOT: ReviewPick = { problemId: 'fifo', reason: 'rtl-gave-up', standing: 'hot', lastPracticedAt: LAST };
const now = new Date(2026, 11, 8, 12).getTime();
const panel = (problems: ProblemSummary[], picks: TodayPicks, starting: string | null = null) => {
  const fns = { onStart: vi.fn(), onResume: vi.fn() };
  return { ...render(<TodayPanel problems={problems} now={now} starting={starting} picks={picks} {...fns} />), ...fns };
};

it('shows the next problem and the hot spot with why it was picked', async () => {
  const { onStart } = panel([LFSR, FIFO], { newProblemId: 'lfsr', review: HOT });
  const region = within(screen.getByRole('region', { name: 'Today' }));
  for (const text of ['Next up', 'LFSR', 'Easy', 'Hot spot', 'Synchronous FIFO', 'Last time: gave up on the RTL', 'Last practiced 8 days ago']) {
    expect(region.getByText(text)).toBeTruthy();
  }
  await userEvent.click(region.getByRole('button', { name: 'Start' }));
  expect(onStart).toHaveBeenLastCalledWith('lfsr');
  await userEvent.click(region.getByRole('button', { name: 'Again' }));
  expect(onStart).toHaveBeenLastCalledWith('fifo');
});

it('calls a pick that is not hot a review', () => {
  panel([FIFO], { review: { ...HOT, reason: 'scores', averageScore: 4.4, standing: 'gold' } });
  expect(screen.getByText('Review')).toBeTruthy();
  expect(screen.queryByText('Hot spot')).toBeNull();
});

it('the next problem lists difficulty and tags', () => {
  panel([summary('lfsr', 'LFSR', { meta: { difficulty: 'hard', tags: ['rtl', 'fsm'] } })], { newProblemId: 'lfsr' });
  expect(screen.getByText('Hard · rtl, fsm')).toBeTruthy();
});

it('a good last result shows its average score', () => {
  panel([FIFO], { review: { ...HOT, reason: 'scores', averageScore: 3.5, standing: 'placed' } });
  expect(screen.getByText('Last time: average score 3.5 / 5')).toBeTruthy();
});

it('resumes the next problem when it has an unfinished session', async () => {
  const { onResume, onStart } = panel([{ ...LFSR, attempts: 1, resumeSessionId: 's7' }], { newProblemId: 'lfsr' });
  await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
  expect(onResume).toHaveBeenCalledExactlyOnceWith('s7');
  expect(onStart).not.toHaveBeenCalled();
});

it('empty slots say why', () => {
  const { unmount } = panel([LFSR], {});
  expect(screen.getByText('You have tried every problem')).toBeTruthy();
  expect(screen.getByText('Finish a problem to get a review pick')).toBeTruthy();
  unmount();
  panel([FIFO], {});
  expect(screen.getByText('Everything you have tried was practiced today')).toBeTruthy();
});

it('a session that was only abandoned does not count as practiced today', () => {
  panel([{ ...LFSR, attempts: 1, resumeSessionId: 's7' }], { newProblemId: 'lfsr' });
  expect(screen.getByText('Finish a problem to get a review pick')).toBeTruthy();
});

it('a pick the page does not know is shown as empty', () => {
  panel([FIFO], { newProblemId: 'gone' });
  expect(screen.getByText('You have tried every problem')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
});

it('buttons are disabled while a session starts, and the started pick says so', () => {
  panel([LFSR, FIFO], { newProblemId: 'lfsr', review: HOT }, 'lfsr');
  expect((screen.getByRole('button', { name: 'Starting…' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Again' }) as HTMLButtonElement).disabled).toBe(true);
});
