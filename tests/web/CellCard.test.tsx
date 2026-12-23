import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CellCard } from '../../web/src/components/CellCard.tsx';
import { summary } from './fixtures.ts';

const NOW = new Date(2026, 11, 22, 12).getTime();
const LFSR = summary('lfsr', 'LFSR');
const FIFO = summary('fifo', 'Synchronous FIFO', {
  standing: 'placed', attempts: 3, finishedSessions: 2, bestTotalMs: 1_681_000, lastPracticedAt: new Date(2026, 11, 20, 9).toISOString(),
  meta: { block: 'flow', difficulty: 'medium', suggestedMinutes: 30, companies: [{ name: 'Globex', source: 'my onsite', note: 'depth 6' }, { name: 'Acme', source: 'a friend' }] },
});

const card = (over: Partial<Parameters<typeof CellCard>[0]> = {}) => {
  const fns = { onStart: vi.fn(), onResume: vi.fn(), onClose: vi.fn() };
  render(<><p>outside</p><CellCard problem={LFSR} now={NOW} starting={null} {...fns} {...over} /></>);
  return fns;
};

it('shows what the cell stands for', () => {
  card({ problem: FIFO });
  const text = screen.getByRole('dialog', { name: 'Synchronous FIFO' }).textContent!;
  for (const part of ['FLOW CONTROL', 'medium', '30 min', 'Globex', 'Acme', 'placed', '28:01', '2 days ago']) expect(text).toContain(part);
});

it('offers Start for a problem with no finished session', async () => {
  const { onStart } = card();
  await userEvent.click(screen.getByRole('button', { name: 'Start' }));
  expect(onStart).toHaveBeenCalledExactlyOnceWith('lfsr');
});

it('offers Again after a finished session', () => {
  card({ problem: FIFO });
  expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
});

it('offers Resume and Start over for a resumable session', async () => {
  const { onStart, onResume } = card({ problem: { ...LFSR, resumeSessionId: 's1' } });
  await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
  expect(onResume).toHaveBeenCalledExactlyOnceWith('s1');
  expect(onStart).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole('button', { name: 'Start over' }));
  expect(onStart).toHaveBeenCalledExactlyOnceWith('lfsr');
});

it('disables its buttons while a session is being started', () => {
  card({ starting: 'lfsr' });
  expect((screen.getByRole('button', { name: 'Starting…' }) as HTMLButtonElement).disabled).toBe(true);
});

it('closes on Escape, on a click outside and on its close button, and not on a click inside', async () => {
  const { onClose } = card();
  await userEvent.click(screen.getByText('LFSR'));
  expect(onClose).not.toHaveBeenCalled();
  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByText('outside'));
  expect(onClose).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(3);
});

it('shows companies with their source on hover', () => {
  card({ problem: FIFO });
  expect(screen.getByText('Globex').getAttribute('title')).toBe('my onsite — depth 6');
  expect(screen.getByText('Acme').getAttribute('title')).toBe('a friend');
});

it('comes into view, since the row that opened it can be far below the die', () => {
  const into = vi.spyOn(Element.prototype, 'scrollIntoView');
  card();
  expect(into).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
  expect(into.mock.contexts[0]).toBe(screen.getByRole('dialog', { name: 'LFSR' }));
  into.mockRestore();
});
