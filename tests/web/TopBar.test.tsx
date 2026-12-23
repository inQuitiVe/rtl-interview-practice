import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Progress } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { TopBar } from '../../web/src/components/TopBar.tsx';
import { streakText } from '../../web/src/lib/progress.ts';

const p = (o: Partial<Progress> = {}): Progress => ({ today: '2026-12-22', streakDays: 0, days: [], ...o });

beforeEach(() => {
  vi.spyOn(api, 'grader').mockResolvedValue({ current: { provider: 'claude', model: 'sonnet' }, models: [{ provider: 'claude', model: 'sonnet', label: 'Sonnet' }] });
  vi.spyOn(api, 'progress').mockResolvedValue(p({ streakDays: 3, lastFinishedDay: '2026-12-22' }));
});
afterEach(() => {
  vi.restoreAllMocks();
});

const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><TopBar /></MemoryRouter>);

it('streak text', () => {
  expect(streakText(p({ streakDays: 3, lastFinishedDay: '2026-12-22' }))).toBe('3-day streak');
  expect(streakText(p({ lastFinishedDay: '2026-12-20' }))).toBe('0-day streak · last run 2 days ago');
  expect(streakText(p({ lastFinishedDay: '2026-11-30' }))).toBe('0-day streak · last run 22 days ago');
  expect(streakText(p())).toBe('0-day streak');
});

it('shows the three links, the streak and the grader', async () => {
  at('/');
  expect(screen.getByText('RTL Practice')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Floorplan' }).getAttribute('href')).toBe('/');
  expect(screen.getByRole('link', { name: 'History' }).getAttribute('href')).toBe('/history');
  expect(screen.getByRole('link', { name: 'Notes' }).getAttribute('href')).toBe('/notes');
  expect(await screen.findByText('3-day streak')).toBeTruthy();
  expect(await screen.findByRole('combobox', { name: 'Grader' })).toBeTruthy();
});

it('works without the streak when it cannot be loaded', async () => {
  vi.spyOn(api, 'progress').mockRejectedValue(new Error('down'));
  at('/');
  expect(await screen.findByRole('combobox', { name: 'Grader' })).toBeTruthy();
  expect(screen.queryByText(/streak/)).toBeNull();
});

it('is not shown on the session page, and is shown on its summary and whiteboard pages', async () => {
  const session = at('/session/x');
  expect(session.container.innerHTML).toBe('');
  session.unmount();
  for (const path of ['/session/x/summary', '/session/x/whiteboard']) {
    const page = at(path);
    expect(screen.getByText('RTL Practice')).toBeTruthy();
    await screen.findByText('3-day streak');
    page.unmount();
  }
});
