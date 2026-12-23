import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { api } from '../../web/src/api.ts';
import { FloorplanDie } from '../../web/src/components/FloorplanDie.tsx';
import { summary } from './fixtures.ts';

const FIFO = summary('fifo', 'Synchronous FIFO', { standing: 'gold', finishedSessions: 1, attempts: 1, meta: { block: 'flow' } });
const LFSR = summary('lfsr', 'LFSR', { resumeSessionId: 's1', attempts: 1 });

afterEach(() => {
  vi.restoreAllMocks();
});

const die = (over: Partial<Parameters<typeof FloorplanDie>[0]> = {}) => {
  const onSelect = vi.fn();
  render(<FloorplanDie problems={[FIFO, LFSR]} selectedId={null} dimmed={new Set()} onSelect={onSelect} {...over} />);
  return onSelect;
};
const cell = (name: string) => screen.getByRole('button', { name });

it('draws one button per problem, named by title, difficulty and standing', () => {
  die();
  expect(cell('Synchronous FIFO, easy, gold').textContent).toContain('FIFO');
  expect(cell('LFSR, easy, not placed, resume')).toBeTruthy();
  expect(screen.getAllByRole('button')).toHaveLength(2);
});

it('a click, Enter or Space selects a cell and starts nothing', async () => {
  const start = vi.spyOn(api, 'startSession');
  const onSelect = die();
  await userEvent.click(cell('Synchronous FIFO, easy, gold'));
  expect(onSelect).toHaveBeenLastCalledWith('fifo');
  cell('LFSR, easy, not placed, resume').focus();
  await userEvent.keyboard('{Enter}');
  expect(onSelect).toHaveBeenLastCalledWith('lfsr');
  await userEvent.keyboard(' ');
  expect(onSelect).toHaveBeenCalledTimes(3);
  expect(start).not.toHaveBeenCalled();
});

it('the START bubble sits on the next-up cell and only selects it', async () => {
  const start = vi.spyOn(api, 'startSession');
  const onSelect = die({ nextUpId: 'lfsr' });
  await userEvent.click(cell('START: LFSR'));
  expect(onSelect).toHaveBeenCalledExactlyOnceWith('lfsr');
  expect(start).not.toHaveBeenCalled();
});

it('draws no bubble without a next-up problem on the die', () => {
  die({ nextUpId: 'gone' });
  expect(screen.queryByRole('button', { name: /^START/ })).toBeNull();
});

it('dims the cells a filter excludes and marks the selected one', () => {
  die({ dimmed: new Set(['lfsr']), selectedId: 'fifo' });
  expect(cell('LFSR, easy, not placed, resume').classList.contains('dim')).toBe(true);
  expect(cell('Synchronous FIFO, easy, gold').classList.contains('dim')).toBe(false);
  expect(cell('Synchronous FIFO, easy, gold').getAttribute('aria-pressed')).toBe('true');
  expect(cell('LFSR, easy, not placed, resume').getAttribute('aria-pressed')).toBe('false');
});

it('shows the block labels and the chip marking', () => {
  die();
  for (const label of ['I/O & SERIAL', 'FLOW CONTROL', 'DATAPATH & FSM']) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByText('2 CELLS · 1 PLACED')).toBeTruthy();
});
