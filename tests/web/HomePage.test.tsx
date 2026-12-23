import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { HomePage } from '../../web/src/pages/HomePage.tsx';
import { summary } from './fixtures.ts';

const FIFO = summary('fifo', 'Synchronous FIFO', {
  standing: 'hot', attempts: 1, finishedSessions: 1, lastPracticedAt: '2026-12-01T09:00:00.000Z',
  meta: { block: 'flow', companies: [{ name: 'Globex', source: 'my onsite', note: 'depth 6' }, { name: 'Acme', source: 'a friend' }] },
});
const LFSR = summary('lfsr', 'LFSR');
const CDC = summary('cdc', 'CDC', { attempts: 1, resumeSessionId: 's9', lastPracticedAt: '2026-12-02T09:00:00.000Z', meta: { block: 'clock', difficulty: 'hard' } });

function Where() {
  return <p>at {useLocation().pathname}</p>;
}
const page = () => render(
  <MemoryRouter>
    <Routes><Route path="/" element={<HomePage />} /><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
);
const row = (name: RegExp) => screen.getByRole('row', { name });
const noRow = (name: RegExp) => screen.queryByRole('row', { name });
const cell = (name: RegExp) => screen.getByRole('button', { name });
const options = (el: HTMLElement) => [...el.querySelectorAll('option')].map((o) => o.textContent);
const today = () => within(screen.getByRole('region', { name: 'Today' }));

beforeEach(() => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([FIFO, LFSR, CDC]);
  vi.spyOn(api, 'today').mockResolvedValue({ newProblemId: 'lfsr' });
  vi.spyOn(api, 'progress').mockResolvedValue({ today: '2026-12-22', streakDays: 0, days: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('shows every problem on the die and in the table', async () => {
  page();
  await screen.findByRole('row', { name: /Synchronous FIFO/ });
  expect(cell(/^Synchronous FIFO, easy, hot$/)).toBeTruthy();
  expect(cell(/^LFSR, easy, not placed$/)).toBeTruthy();
  expect(cell(/^CDC, hard, not placed, resume$/)).toBeTruthy();
  expect(row(/LFSR/)).toBeTruthy();
  expect(row(/CDC/)).toBeTruthy();
  expect(screen.getByText('0 / 3 placed · 0 gold · 1 hot')).toBeTruthy();
});

it('only a start button starts a session', async () => {
  const start = vi.spyOn(api, 'startSession').mockResolvedValue({ state: { id: 's1' } } as SessionView);
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  await userEvent.click(cell(/^Synchronous FIFO, easy, hot$/));
  expect(screen.getByRole('dialog', { name: 'Synchronous FIFO' })).toBeTruthy();
  await userEvent.click(cell(/^START: LFSR$/));
  await userEvent.click(within(row(/LFSR/)).getByText('LFSR'));
  expect(start).not.toHaveBeenCalled();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('dialog', { name: 'LFSR' })).toBeTruthy(); // the last selection's card
  await userEvent.click(today().getByRole('button', { name: 'Start' }));
  expect(start).toHaveBeenCalledExactlyOnceWith('lfsr'); // one click from the home page
  expect(await screen.findByText('at /session/s1')).toBeTruthy();
});

it('selecting a cell highlights its row, also after its card is closed', async () => {
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  await userEvent.click(cell(/^Synchronous FIFO/));
  expect(row(/Synchronous FIFO/).getAttribute('aria-selected')).toBe('true');
  expect(row(/LFSR/).getAttribute('aria-selected')).toBe('false');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(row(/Synchronous FIFO/).getAttribute('aria-selected')).toBe('true');
});

it('Resume opens the unfinished session without starting one', async () => {
  const start = vi.spyOn(api, 'startSession');
  page();
  await userEvent.click(within(await screen.findByRole('row', { name: /CDC/ })).getByRole('button', { name: 'Resume' }));
  expect(await screen.findByText('at /session/s9')).toBeTruthy();
  expect(start).not.toHaveBeenCalled();
});

it('a failed start says why and lets you try again', async () => {
  vi.spyOn(api, 'startSession').mockRejectedValue(new Error('disk full'));
  page();
  await userEvent.click(within(await screen.findByRole('row', { name: /LFSR/ })).getByRole('button', { name: 'Start' }));
  expect(await screen.findByText('disk full')).toBeTruthy();
  expect((today().getByRole('button', { name: 'Start' }) as HTMLButtonElement).disabled).toBe(false);
});

it('a filter dims the cells it excludes and hides their rows', async () => {
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search' }), 'fifo');
  expect(cell(/^LFSR, easy/).classList.contains('dim')).toBe(true);
  expect(cell(/^Synchronous FIFO/).classList.contains('dim')).toBe(false);
  expect(noRow(/LFSR/)).toBeNull();
  expect(row(/Synchronous FIFO/)).toBeTruthy();
});

it('standing chips keep the cells that are not placed or hot', async () => {
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  const chips = within(screen.getByRole('group', { name: 'Standing' }));
  await userEvent.click(chips.getByRole('button', { name: 'Hot' }));
  expect(chips.getByRole('button', { name: 'Hot' }).getAttribute('aria-pressed')).toBe('true');
  expect(noRow(/LFSR/)).toBeNull();
  await userEvent.click(chips.getByRole('button', { name: 'Not placed' }));
  expect(noRow(/Synchronous FIFO/)).toBeNull();
  expect(row(/LFSR/)).toBeTruthy();
});

it('difficulty chips filter the rows and show which one is on', async () => {
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  const chips = within(screen.getByRole('group', { name: 'Difficulty' }));
  await userEvent.click(chips.getByRole('button', { name: 'Hard' }));
  expect(chips.getByRole('button', { name: 'Hard' }).getAttribute('aria-pressed')).toBe('true');
  expect(chips.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('false');
  expect(noRow(/LFSR/)).toBeNull();
  expect(row(/CDC/)).toBeTruthy();
});

it('filters by the Company dropdown', async () => {
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  const company = screen.getByRole('combobox', { name: 'Company' });
  expect(options(company)).toEqual(['All', 'Acme', 'Globex']);
  await userEvent.selectOptions(company, 'Acme');
  expect(noRow(/LFSR/)).toBeNull();
  expect(row(/Synchronous FIFO/)).toBeTruthy();
});

it('offers only "All" when no problem lists a company', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([LFSR]);
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  expect(options(screen.getByRole('combobox', { name: 'Company' }))).toEqual(['All']);
});

it('sorts by block', async () => {
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sort' }), 'By block');
  const titles = screen.getAllByRole('row').slice(1).map((r) => r.querySelector('.problem-title')!.textContent);
  expect(titles).toEqual(['CDC', 'Synchronous FIFO', 'LFSR']);
});

it('if the picks and the progress cannot be loaded, the problems still show', async () => {
  vi.spyOn(api, 'today').mockRejectedValue(new Error('boom'));
  vi.spyOn(api, 'progress').mockRejectedValue(new Error('boom'));
  page();
  expect(await screen.findByRole('row', { name: /LFSR/ })).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Today' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^START/ })).toBeNull();
});
