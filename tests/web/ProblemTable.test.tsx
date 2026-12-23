import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pips } from '../../web/src/components/Pips.tsx';
import { ProblemTable } from '../../web/src/components/ProblemTable.tsx';
import { summary } from './fixtures.ts';

const NOW = new Date(2026, 11, 8, 12).getTime();
const FIFO = summary('fifo', 'Synchronous FIFO', {
  standing: 'gold', attempts: 3, finishedSessions: 2, lastAverageScore: 4.4, bestTotalMs: 1_122_000, lastPracticedAt: new Date(2026, 11, 5, 9).toISOString(),
  meta: { block: 'flow', companies: [{ name: 'Globex', source: 'my onsite', note: 'depth 6' }, { name: 'Acme', source: 'a friend' }] },
});
const LFSR = summary('lfsr', 'LFSR');

const table = (over: Partial<Parameters<typeof ProblemTable>[0]> = {}) => {
  const fns = { onSelect: vi.fn(), onStart: vi.fn(), onResume: vi.fn() };
  render(<ProblemTable problems={[FIFO, LFSR]} now={NOW} selectedId={null} starting={null} {...fns} {...over} />);
  return fns;
};
const row = (name: RegExp) => screen.getByRole('row', { name });

it('pips fill to the rounded score and say the exact one', () => {
  render(<><Pips value={4.4} /><Pips value={3.5} /><Pips /></>);
  expect(screen.getByRole('img', { name: '4.4 of 5' }).querySelectorAll('.on')).toHaveLength(4);
  expect(screen.getByRole('img', { name: '3.5 of 5' }).querySelectorAll('.on')).toHaveLength(4);
  expect(screen.getByRole('img', { name: 'no score' }).querySelectorAll('.on')).toHaveLength(0);
});

it('shows a row per problem with its record', () => {
  table();
  const fifo = row(/Synchronous FIFO/);
  for (const part of ['FLOW CONTROL', 'easy', '18:42', '3', 'Globex, Acme']) expect(fifo.textContent).toContain(part);
  expect(within(fifo).getByRole('img', { name: '4.4 of 5' })).toBeTruthy();
  expect(within(fifo).getByRole('img', { name: 'gold' })).toBeTruthy();
  expect(within(fifo).getByText('Globex').getAttribute('title')).toBe('my onsite — depth 6');
  expect(within(fifo).getByTitle('Last practiced 3 days ago').textContent).toBe('3');
  const lfsr = row(/LFSR/);
  expect(within(lfsr).getByRole('img', { name: 'not placed' })).toBeTruthy();
  expect(within(lfsr).getByRole('img', { name: 'no score' })).toBeTruthy();
  expect(lfsr.textContent).not.toMatch(/Globex|Acme/);
});

it('a click on a row selects it and starts nothing; its button starts and does not select', async () => {
  const { onSelect, onStart } = table();
  await userEvent.click(screen.getByText('LFSR'));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith('lfsr');
  expect(onStart).not.toHaveBeenCalled();
  await userEvent.click(within(row(/LFSR/)).getByRole('button', { name: 'Start' }));
  expect(onStart).toHaveBeenCalledExactlyOnceWith('lfsr');
  expect(onSelect).toHaveBeenCalledTimes(1);
});

it('marks the selected row', () => {
  table({ selectedId: 'fifo' });
  expect(row(/Synchronous FIFO/).getAttribute('aria-selected')).toBe('true');
  expect(row(/LFSR/).getAttribute('aria-selected')).toBe('false');
});

it('a resumable problem offers Resume and Start over', async () => {
  const { onResume } = table({ problems: [{ ...LFSR, resumeSessionId: 's9' }] });
  expect(screen.getByRole('button', { name: 'Start over' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Resume' }));
  expect(onResume).toHaveBeenCalledExactlyOnceWith('s9');
});

it('says when no problem is left', () => {
  table({ problems: [] });
  expect(screen.getByText('No problems match these filters.')).toBeTruthy();
});
