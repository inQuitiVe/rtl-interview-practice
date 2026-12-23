import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { PhaseBar } from '../../web/src/components/PhaseBar.tsx';

const view = {
  state: { phase: 'followup-0', followups: [{ id: '01-a' }, { id: '02-b' }] },
  problem: { meta: { suggestedMinutes: 30 } },
  times: {
    byPhase: { whiteboard: { activeMs: 776_000, aiWaitMs: 0 }, rtl: { activeMs: 60_000, aiWaitMs: 0 }, 'followup-0': { activeMs: 0, aiWaitMs: 0 } },
    totalActiveMs: 836_000, overtime: false, pausedForAi: true, computedAt: 0,
  },
} as unknown as SessionView;

beforeEach(() => {
  vi.spyOn(api, 'grader').mockResolvedValue({ current: { provider: 'claude', model: 'a' }, models: [{ provider: 'claude', model: 'a', label: 'A' }] });
  render(<MemoryRouter><PhaseBar view={view} waiting={false} /></MemoryRouter>);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('names each phase with its state and time', async () => {
  await screen.findByRole('combobox', { name: 'Grader' });
  expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([
    'Whiteboard: done, 12:56', 'RTL: done, 01:00', 'Code review: skipped', 'Follow-up 1: current', 'Follow-up 2: not started',
  ]);
  expect(screen.getByRole('listitem', { name: 'Whiteboard: done, 12:56' }).textContent).toBe('ARCH12:56');
  expect(screen.getByRole('listitem', { name: 'Follow-up 1: current' }).getAttribute('aria-current')).toBe('step');
  expect(screen.getAllByRole('listitem').filter((li) => li.hasAttribute('aria-current'))).toHaveLength(1);
});

it('leaves to the floorplan and carries the clock and the grader select', async () => {
  expect(screen.getByRole('link', { name: 'Leave session' }).getAttribute('href')).toBe('/');
  expect(await screen.findByRole('combobox', { name: 'Grader' })).toBeTruthy();
  expect(screen.getByText('13:56')).toBeTruthy(); // the total
});
