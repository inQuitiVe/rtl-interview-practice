import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { SessionSummary } from '../../shared/types.ts';
import { api, ApiError } from '../../web/src/api.ts';
import { TopBar } from '../../web/src/components/TopBar.tsx';
import { HistoryPage } from '../../web/src/pages/HistoryPage.tsx';
import { summary } from './fixtures.ts';

const S: SessionSummary = { id: '2026-12-07T195050_sync-fifo', problemId: 'sync-fifo', title: 'Synchronous FIFO', createdAt: '2026-12-07T19:50:50Z', phase: 'done', totalActiveMs: 418_000, whiteboardRounds: 2, rtlAttempts: 2, flags: [] };
const page = () => render(<MemoryRouter><HistoryPage /></MemoryRouter>);

beforeEach(() => {
  vi.spyOn(api, 'listProblems').mockResolvedValue([summary('sync-fifo', 'Synchronous FIFO', { standing: 'hot' })]);
});
afterEach(() => vi.restoreAllMocks());

it("shows each problem's standing beside its title", async () => {
  vi.spyOn(api, 'listSessions').mockResolvedValue([S, { ...S, id: 'x', problemId: 'retired', title: 'Retired Problem' }]);
  page();
  const fifo = await screen.findByRole('heading', { name: /Synchronous FIFO/ });
  expect(await within(fifo).findByRole('img', { name: 'hot' })).toBeTruthy();
  const retired = screen.getByRole('heading', { name: 'Retired Problem' }); // no longer in the bank
  expect(within(retired).queryByRole('img')).toBeNull();
});

it('shows the history although the problem list cannot load', async () => {
  vi.spyOn(api, 'listProblems').mockRejectedValue(new Error('boom'));
  vi.spyOn(api, 'listSessions').mockResolvedValue([S]);
  page();
  expect(await screen.findByRole('heading', { name: 'Synchronous FIFO' })).toBeTruthy();
  expect(screen.queryByText('boom')).toBeNull();
});

it('Cancel sends nothing', async () => {
  vi.spyOn(api, 'listSessions').mockResolvedValue([S]);
  const del = vi.spyOn(api, 'deleteProblemSessions');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  page();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete records' }));
  expect(confirm).toHaveBeenCalledWith('Delete the only attempt of Synchronous FIFO? Its best time and history will be cleared. The files are moved to sessions/_deleted/.');
  expect(del).not.toHaveBeenCalled();
});

it('OK deletes, disables the button meanwhile, and reloads', async () => {
  vi.spyOn(api, 'listSessions').mockResolvedValueOnce([S]).mockResolvedValueOnce([]);
  let finish!: (v: { deleted: number }) => void;
  const del = vi.spyOn(api, 'deleteProblemSessions').mockReturnValue(new Promise((r) => (finish = r)));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  page();
  const button = await screen.findByRole('button', { name: 'Delete records' });
  await userEvent.click(button);
  expect(del).toHaveBeenCalledWith('sync-fifo');
  expect((button as HTMLButtonElement).disabled).toBe(true);
  finish({ deleted: 1 });
  expect(await screen.findByText(/No sessions yet/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'the floorplan' }).getAttribute('href')).toBe('/');
  expect(api.listProblems).toHaveBeenCalledTimes(2); // the cell may have changed with its records
});

it("shows the server's message when deleting fails", async () => {
  vi.spyOn(api, 'listSessions').mockResolvedValue([S]);
  vi.spyOn(api, 'deleteProblemSessions').mockRejectedValue(new ApiError(409, 'A request for one of these sessions is still running'));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  page();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete records' }));
  await waitFor(() => expect(screen.getByText('A request for one of these sessions is still running')).toBeTruthy());
});

it('the streak in the top bar follows a delete', async () => {
  vi.spyOn(api, 'grader').mockResolvedValue({ current: { provider: 'claude', model: 'a' }, models: [] });
  vi.spyOn(api, 'progress').mockResolvedValueOnce({ today: '2026-12-07', streakDays: 1, days: [] }).mockResolvedValue({ today: '2026-12-07', streakDays: 0, days: [] });
  vi.spyOn(api, 'listSessions').mockResolvedValueOnce([S]).mockResolvedValue([]);
  vi.spyOn(api, 'deleteProblemSessions').mockResolvedValue({ deleted: 1 });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<MemoryRouter><TopBar /><HistoryPage /></MemoryRouter>);
  expect(await screen.findByText('1-day streak')).toBeTruthy();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete records' }));
  expect(await screen.findByText('0-day streak')).toBeTruthy();
});
