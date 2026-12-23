import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SimResult } from '../../shared/types.ts';
import { TestResults } from '../../web/src/components/TestResults.tsx';

const FAIL: SimResult = {
  status: 'fail', log: 'THE-LOG',
  tests: [
    { name: 'reset', passed: true },
    { name: 'fill', passed: false, cycle: 42, expected: '0x1', got: '0x0' },
    { name: 'drain', passed: false, cycle: 77 },
  ],
};
const PASS: SimResult = { status: 'pass', log: 'THE-LOG', tests: [{ name: 'reset', passed: true }, { name: 'fill', passed: true }] };
const tab = (name: string) => screen.getByRole('tab', { name });

it('shows every test as a chip and the first failure in detail', async () => {
  render(<TestResults sim={FAIL} run={3} />);
  expect(screen.getByText('2 of 3 failed · Run 3')).toBeTruthy();
  expect(screen.getByLabelText('reset: passed')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'fill: failed' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText(/fill.*cycle 42.*expected 0x1.*got 0x0/)).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'drain: failed' }));
  expect(screen.getByText(/drain.*cycle 77/)).toBeTruthy();
  expect(screen.queryByText(/fill.*cycle 42/)).toBeNull();
});

it('a new run starts again at its first failure', async () => {
  const { rerender } = render(<TestResults sim={FAIL} run={3} />);
  await userEvent.click(screen.getByRole('button', { name: 'drain: failed' }));
  rerender(<TestResults sim={{ ...FAIL, tests: [{ name: 'reset', passed: false, cycle: 2 }, ...FAIL.tests.slice(1)] }} run={4} />);
  expect(screen.getByRole('button', { name: 'reset: failed' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText(/reset.*cycle 2/)).toBeTruthy();
});

it('a pass names every test', () => {
  render(<TestResults sim={PASS} />);
  expect(screen.getByText('All 2 passed')).toBeTruthy();
  expect(screen.getByLabelText('reset: passed')).toBeTruthy();
  expect(screen.getByLabelText('fill: passed')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('keeps the compile log, the timeout message and the empty-run line', () => {
  const { rerender } = render(<TestResults sim={{ status: 'compile_error', tests: [], log: '%Error: x' }} />);
  expect(screen.getByText('Compile error')).toBeTruthy();
  expect(screen.getByText('%Error: x')).toBeTruthy();
  rerender(<TestResults sim={{ status: 'timeout', tests: [], log: '' }} />);
  expect(screen.getByText('Simulation timed out')).toBeTruthy();
  rerender(<TestResults sim={{ status: 'fail', tests: [], log: '' }} />);
  expect(screen.getByText('The testbench reported no results; it may have stopped early.')).toBeTruthy();
});

it('the Log tab shows the log; the Lint tab exists only with lint', async () => {
  const { rerender } = render(<TestResults sim={PASS} />);
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Test cases', 'Log']);
  expect(screen.queryByText('THE-LOG')).toBeNull();
  await userEvent.click(tab('Log'));
  expect(tab('Log').getAttribute('aria-selected')).toBe('true');
  expect(screen.getByText('THE-LOG')).toBeTruthy();
  expect(screen.queryByText('All 2 passed')).toBeNull();
  rerender(<TestResults sim={PASS} lint={['%Warning-X']} />);
  await userEvent.click(tab('Lint (1)'));
  expect(screen.getByText('%Warning-X')).toBeTruthy();
  rerender(<TestResults sim={PASS} lint={[]} />);
  expect(tab('Lint (0)')).toBeTruthy();
});

it('says so when the log is empty', async () => {
  render(<TestResults sim={{ ...PASS, log: ' \n' }} />);
  await userEvent.click(tab('Log'));
  expect(screen.getByText('The log is empty.')).toBeTruthy();
});

it('a new run brings the test cases back to the front', async () => {
  const { rerender } = render(<TestResults sim={PASS} run={1} />);
  await userEvent.click(tab('Log'));
  rerender(<TestResults sim={FAIL} run={2} />);
  expect(screen.getByText('2 of 3 failed · Run 2')).toBeTruthy();
});

it('links the waveform only when it knows the session', () => {
  const sim = { ...PASS, vcdPath: 'followup-01/sim-attempt-2.vcd' };
  const { rerender } = render(<TestResults sim={sim} />);
  expect(screen.queryByText('Download waveform (VCD)')).toBeNull();
  rerender(<TestResults sim={sim} sessionId="2026-12-07T100000_mini" />);
  expect(screen.getByText('Download waveform (VCD)').getAttribute('href')).toBe('/api/sessions/2026-12-07T100000_mini/files/followup-01/sim-attempt-2.vcd');
});

it('comes into view with every new run', () => {
  const into = vi.spyOn(Element.prototype, 'scrollIntoView');
  const failed: SimResult = { status: 'compile_error', log: 'x', tests: [] };
  const { container, rerender } = render(<TestResults sim={failed} />);
  expect(into).toHaveBeenLastCalledWith({ block: 'nearest' });
  expect(into.mock.contexts.at(-1)).toBe(container.querySelector('.results-pane'));
  rerender(<TestResults sim={failed} run={1} />); // the same run
  expect(into).toHaveBeenCalledTimes(1);
  rerender(<TestResults sim={{ ...failed }} run={2} />);
  expect(into).toHaveBeenCalledTimes(2);
  into.mockRestore();
});

it('a run that stopped early after passing tests does not count failures', () => {
  render(<TestResults sim={{ status: 'fail', log: '', tests: [{ name: 'reset', passed: true }] }} run={2} />);
  expect(screen.getByText('Stopped early after 1 passed test · Run 2')).toBeTruthy();
  expect(screen.getByText('The simulation ended before the testbench was done; the log may say why.')).toBeTruthy();
  expect(screen.queryByText(/0 of 1/)).toBeNull();
});
