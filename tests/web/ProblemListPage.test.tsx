import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { CompanyRef, Difficulty, ProblemSummary, SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { ProblemListPage } from '../../web/src/pages/ProblemListPage.tsx';

const S = (id: string, title: string, companies: CompanyRef[] = [], difficulty: Difficulty = 'easy', practice: Partial<ProblemSummary> = {}): ProblemSummary => ({
  meta: { id, title, difficulty, tags: [], companies, suggestedMinutes: 10, topModule: 'm' },
  attempts: 0,
  ...practice,
});
const FIFO = S('fifo', 'Synchronous FIFO', [{ name: 'Globex', source: 'my onsite', note: 'depth 6' }, { name: 'Acme', source: 'a friend' }]);
const LFSR = S('lfsr', 'LFSR');
const page = () => render(<MemoryRouter><ProblemListPage /></MemoryRouter>);
const options = (el: HTMLElement) => [...el.querySelectorAll('option')].map((o) => o.textContent);

beforeEach(() => {
  vi.spyOn(api, 'today').mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows each problem's companies with their source and filters by the Company dropdown", async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([FIFO, LFSR]);
  page();
  const fifo = await screen.findByRole('article', { name: 'Synchronous FIFO' });
  expect(fifo.textContent).toContain('Globex, Acme');
  expect(within(fifo).getByText('Globex').getAttribute('title')).toBe('my onsite — depth 6');
  expect(within(fifo).getByText('Acme').getAttribute('title')).toBe('a friend');
  expect(screen.getByRole('article', { name: 'LFSR' }).textContent).not.toMatch(/Globex|Acme/);
  const company = screen.getByRole('combobox', { name: 'Company' });
  expect(options(company)).toEqual(['All', 'Acme', 'Globex']);
  await userEvent.selectOptions(company, 'Acme');
  expect(screen.queryByRole('article', { name: 'LFSR' })).toBeNull();
  expect(screen.getByRole('article', { name: 'Synchronous FIFO' })).toBeTruthy();
});

it('offers only "All" when no problem lists a company', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([LFSR]);
  page();
  await screen.findByRole('article', { name: 'LFSR' });
  expect(options(screen.getByRole('combobox', { name: 'Company' }))).toEqual(['All']);
});

it('difficulty chips filter the cards and show which one is on', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([LFSR, S('cdc', 'CDC', [], 'hard')]);
  page();
  await screen.findByRole('article', { name: 'LFSR' });
  await userEvent.click(within(screen.getByRole('group', { name: 'Difficulty' })).getByRole('button', { name: 'Hard' }));
  expect(screen.getByRole('button', { name: 'Hard' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false');
  expect(screen.queryByRole('article', { name: 'LFSR' })).toBeNull();
  expect(screen.getByRole('article', { name: 'CDC' })).toBeTruthy();
});

it('a card shows not tried yet, or its attempts, best time and when it was last practiced', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 8, 12));
  const practiced = S('fifo', 'Synchronous FIFO', [], 'easy', { attempts: 2, lastPracticedAt: new Date(2026, 11, 5, 9).toISOString(), bestTotalMs: 1_122_000 });
  vi.spyOn(api, 'listProblems').mockResolvedValue([practiced, LFSR]);
  page();
  const fifo = await screen.findByRole('article', { name: 'Synchronous FIFO' });
  expect(fifo.textContent).toContain('2 attempts');
  expect(fifo.textContent).toContain('Best 18:42 · 3 days ago');
  const lfsr = screen.getByRole('article', { name: 'LFSR' });
  expect(lfsr.textContent).toContain('not tried yet');
  expect(lfsr.textContent).toContain('—');
});

it('only the Start button starts a session', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([FIFO, LFSR]);
  const start = vi.spyOn(api, 'startSession').mockResolvedValue({ state: { id: 's1' } } as SessionView);
  page();
  const fifo = await screen.findByRole('article', { name: 'Synchronous FIFO' });
  await userEvent.click(within(fifo).getByRole('heading', { name: 'Synchronous FIFO' }));
  expect(start).not.toHaveBeenCalled();
  await userEvent.click(within(fifo).getByRole('button', { name: 'Start' }));
  expect(start).toHaveBeenCalledWith('fifo');
});
