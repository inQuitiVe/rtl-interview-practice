import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Difficulty, ProblemSummary, SessionView, TodayPicks } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { TodayBanner } from '../../web/src/components/TodayBanner.tsx';
import { ProblemListPage } from '../../web/src/pages/ProblemListPage.tsx';

const S = (id: string, title: string, practice: Partial<ProblemSummary> = {}, difficulty: Difficulty = 'easy', tags: string[] = []): ProblemSummary => ({
  meta: { id, title, difficulty, tags, companies: [], suggestedMinutes: 10, topModule: 'm' },
  attempts: 0,
  ...practice,
});
const LFSR = S('lfsr', 'LFSR');
const FIFO = S('fifo', 'Synchronous FIFO', { attempts: 2, lastPracticedAt: new Date(2026, 11, 0, 9).toISOString() });
const now = new Date(2026, 11, 8, 12).getTime();
const banner = (problems: ProblemSummary[], picks: TodayPicks, starting: string | null = null) =>
  render(<TodayBanner problems={problems} now={now} starting={starting} onStart={vi.fn()} picks={picks} />);

afterEach(() => {
  vi.restoreAllMocks();
});

it('shows the new pick and the review pick with why it was picked', () => {
  banner([LFSR, FIFO], { newProblemId: 'lfsr', review: { problemId: 'fifo', reason: 'rtl-gave-up', lastPracticedAt: new Date(2026, 11, 0, 9).toISOString() } });
  const region = screen.getByRole('region', { name: 'Today' });
  expect(within(region).getByText('LFSR')).toBeTruthy();
  expect(within(region).getByText('Easy')).toBeTruthy();
  expect(within(region).getByText('Last time: gave up on the RTL')).toBeTruthy();
  expect(within(region).getByText('Last practiced 8 days ago')).toBeTruthy();
  expect(within(region).getByRole('button', { name: 'Practice again' })).toBeTruthy();
});

it('the new pick lists difficulty and tags', () => {
  banner([S('lfsr', 'LFSR', {}, 'hard', ['rtl', 'fsm'])], { newProblemId: 'lfsr' });
  expect(screen.getByText('Hard · rtl, fsm')).toBeTruthy();
});

it('a good last result shows its average score', () => {
  banner([FIFO], { review: { problemId: 'fifo', reason: 'scores', averageScore: 3.5, lastPracticedAt: new Date(2026, 11, 0, 9).toISOString() } });
  expect(screen.getByText('Last time: average score 3.5 / 5')).toBeTruthy();
});

it('empty slots say why', () => {
  const { unmount } = banner([LFSR], {});
  expect(screen.getByText('You have tried every problem')).toBeTruthy();
  expect(screen.getByText('Finish a problem to get a review pick')).toBeTruthy();
  unmount();
  banner([FIFO], {});
  expect(screen.getByText('You have tried every problem')).toBeTruthy();
  expect(screen.getByText('Everything you have tried was practiced today')).toBeTruthy();
});

it('a pick the page does not know is shown as empty', () => {
  banner([FIFO], { newProblemId: 'gone' });
  expect(screen.getByText('You have tried every problem')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
});

it('starting a pick opens its session', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([LFSR]);
  vi.spyOn(api, 'today').mockResolvedValue({ newProblemId: 'lfsr' });
  const start = vi.spyOn(api, 'startSession').mockResolvedValue({ state: { id: 's1' } } as SessionView);
  render(<MemoryRouter><ProblemListPage /></MemoryRouter>);
  const region = await screen.findByRole('region', { name: 'Today' });
  await userEvent.click(within(region).getByRole('button', { name: 'Start' }));
  expect(start).toHaveBeenCalledWith('lfsr');
});

it('if the picks cannot be loaded, the problems still show and the banner is left out', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([LFSR]);
  vi.spyOn(api, 'today').mockRejectedValue(new Error('boom'));
  render(<MemoryRouter><ProblemListPage /></MemoryRouter>);
  expect(await screen.findByRole('article', { name: 'LFSR' })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Today' })).toBeNull();
});

it('buttons are disabled while a session starts, and the started pick says so', () => {
  banner([LFSR, FIFO], { newProblemId: 'lfsr', review: { problemId: 'fifo', reason: 'rtl-gave-up', lastPracticedAt: new Date(2026, 11, 0, 9).toISOString() } }, 'lfsr');
  expect((screen.getByRole('button', { name: 'Starting…' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Practice again' }) as HTMLButtonElement).disabled).toBe(true);
});
