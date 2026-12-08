import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { CompanyRef, ProblemSummary } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { ProblemListPage } from '../../web/src/pages/ProblemListPage.tsx';

const S = (id: string, title: string, companies: CompanyRef[] = []): ProblemSummary => ({
  meta: { id, title, difficulty: 'easy', tags: [], companies, suggestedMinutes: 10, topModule: 'm' },
  attempts: 0,
});
const FIFO = S('fifo', 'Synchronous FIFO', [{ name: 'Globex', source: 'my onsite', note: 'depth 6' }, { name: 'Acme', source: 'a friend' }]);
const LFSR = S('lfsr', 'LFSR');
const page = () => render(<MemoryRouter><ProblemListPage /></MemoryRouter>);
const options = (el: HTMLElement) => [...el.querySelectorAll('option')].map((o) => o.textContent);

afterEach(() => vi.restoreAllMocks());

it("shows each problem's companies with their source and filters by the Company dropdown", async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([FIFO, LFSR]);
  page();
  const fifoRow = await screen.findByRole('row', { name: /FIFO/ });
  expect(fifoRow.textContent).toContain('Globex, Acme');
  expect(within(fifoRow).getByText('Globex').getAttribute('title')).toBe('my onsite — depth 6');
  expect(within(fifoRow).getByText('Acme').getAttribute('title')).toBe('a friend');
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  const companiesCol = headers.indexOf('Companies');
  expect(companiesCol).toBeGreaterThan(-1);
  expect(within(screen.getByRole('row', { name: /LFSR/ })).getAllByRole('cell')[companiesCol].textContent).toBe('—');
  const company = screen.getByRole('combobox', { name: 'Company' });
  expect(options(company)).toEqual(['All', 'Acme', 'Globex']);
  await userEvent.selectOptions(company, 'Acme');
  expect(screen.queryByRole('row', { name: /LFSR/ })).toBeNull();
  expect(screen.getByRole('row', { name: /FIFO/ })).toBeTruthy();
});

it('offers only "All" when no problem lists a company', async () => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([LFSR]);
  page();
  await screen.findByRole('row', { name: /LFSR/ });
  expect(options(screen.getByRole('combobox', { name: 'Company' }))).toEqual(['All']);
});
