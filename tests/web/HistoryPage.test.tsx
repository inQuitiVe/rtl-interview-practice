import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { SessionSummary } from '../../shared/types.ts';
import { api, ApiError } from '../../web/src/api.ts';
import { HistoryPage } from '../../web/src/pages/HistoryPage.tsx';

const S: SessionSummary = { id: '2026-12-07T195050_sync-fifo', problemId: 'sync-fifo', title: 'Synchronous FIFO', createdAt: '2026-12-07T19:50:50Z', phase: 'done', totalActiveMs: 418_000, whiteboardRounds: 2, rtlAttempts: 2, flags: [] };
const page = () => render(<MemoryRouter><HistoryPage /></MemoryRouter>);

afterEach(() => vi.restoreAllMocks());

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
});

it("shows the server's message when deleting fails", async () => {
  vi.spyOn(api, 'listSessions').mockResolvedValue([S]);
  vi.spyOn(api, 'deleteProblemSessions').mockRejectedValue(new ApiError(409, 'A request for one of these sessions is still running'));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  page();
  await userEvent.click(await screen.findByRole('button', { name: 'Delete records' }));
  await waitFor(() => expect(screen.getByText('A request for one of these sessions is still running')).toBeTruthy());
});
