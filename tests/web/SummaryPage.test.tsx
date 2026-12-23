import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { SummaryPage } from '../../web/src/pages/SummaryPage.tsx';
import { summary } from './fixtures.ts';
import { finishedView, run } from './resultView.ts';

function Where() {
  return <p>at {useLocation().pathname}</p>;
}
const page = () => render(
  <MemoryRouter initialEntries={['/session/S1/summary']}>
    <Routes><Route path="/session/:id/summary" element={<SummaryPage />} /><Route path="*" element={<Where />} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  vi.spyOn(api, 'getSession').mockResolvedValue(finishedView());
  vi.spyOn(api, 'listSessions').mockResolvedValue([run('S1', 13, 1_681_000)]);
  vi.spyOn(api, 'listProblems').mockResolvedValue([summary('rr', 'Round-Robin Arbiter', { standing: 'placed' })]);
  vi.spyOn(api, 'record').mockResolvedValue({ whiteboard: [], rtl: [], followups: [] });
});
afterEach(() => vi.restoreAllMocks());

it('shows the result, then the review notes and the record', async () => {
  page();
  expect(await screen.findByText('One cell placed on your die. 1 of 1.')).toBeTruthy();
  expect(screen.getByText('Clear.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Record' })).toBeTruthy();
});

it('Practice again starts the problem and opens the session; a failure says why', async () => {
  const start = vi.spyOn(api, 'startSession').mockRejectedValueOnce(new Error('disk full')).mockResolvedValue({ state: { id: 'S2' } } as SessionView);
  page();
  await userEvent.click(await screen.findByRole('button', { name: 'Practice again' }));
  expect(await screen.findByText('disk full')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Practice again' }));
  expect(start).toHaveBeenLastCalledWith('rr');
  expect(await screen.findByText('at /session/S2')).toBeTruthy();
});

it('shows the result although the lists cannot load', async () => {
  vi.spyOn(api, 'listSessions').mockRejectedValue(new Error('x'));
  vi.spyOn(api, 'listProblems').mockRejectedValue(new Error('x'));
  page();
  expect(await screen.findByText('PLACED')).toBeTruthy();
});

it('an unfinished session offers Resume', async () => {
  vi.spyOn(api, 'getSession').mockResolvedValue(finishedView({ state: { phase: 'rtl' } }));
  page();
  expect((await screen.findByRole('link', { name: 'Resume' })).getAttribute('href')).toBe('/session/S1');
});
