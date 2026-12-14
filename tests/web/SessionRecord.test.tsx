import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionRecord as Record, RoundOutcome } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { SessionRecord, roundLabel, runLabel } from '../../web/src/components/SessionRecord.tsx';

const ID = '2026-12-07T100000_mini';
const record: Record = {
  whiteboard: [
    { round: 1, image: 'whiteboard-r1.png', ports: 'PORTS-1', tradeoffs: 'TRADEOFFS-1', outcome: { kind: 'hints', hints: ['HINT-ONE'], appealed: false } },
    { round: 2, image: 'whiteboard-r2.png', ports: 'PORTS-2', tradeoffs: 'TRADEOFFS-2', outcome: { kind: 'passed' } },
  ],
  rtl: [
    { attempt: 1, file: 'rtl-attempt-1.sv', code: 'BAD', result: { status: 'fail', passed: 0, total: 1 }, log: 'sim-attempt-1.log' },
    { attempt: 2, file: 'rtl-attempt-2.sv', code: 'GOOD', result: { status: 'pass', passed: 1, total: 1 }, log: 'sim-attempt-2.log', vcd: 'sim-attempt-2.vcd' },
  ],
  followups: [
    { index: 0, type: 'code', notes: 'my notes', runs: [{ attempt: 1, file: 'followup-01/rtl-attempt-1.sv', code: 'FU-CODE', result: { status: 'pass', passed: 2, total: 2 } }] },
    { index: 1, type: 'discussion', answer: 'my answer' },
    { index: 2, type: 'discussion' },
  ],
};

const summary = (text: string) => screen.getByText(text, { selector: 'summary' });
afterEach(() => vi.restoreAllMocks());

describe('Record labels', () => {
  it.each([
    [{ status: 'pass', passed: 2, total: 2 }, 'Passed (2/2)'],
    [{ status: 'fail', passed: 1, total: 3 }, '2 of 3 tests failed'],
    [{ status: 'fail', passed: 0, total: 0 }, 'Failed'],
    [{ status: 'compile_error', passed: 0, total: 0 }, 'Compile error'],
    [{ status: 'timeout', passed: 1, total: 1 }, 'Timed out'],
    [undefined, 'No saved result'],
  ] as const)('run %j is "%s"', (r, label) => expect(runLabel(r)).toBe(label));

  it.each([
    [{ kind: 'passed' }, 'Passed'],
    [{ kind: 'hints', hints: [], appealed: false }, 'Hints shown'],
    [{ kind: 'hints', hints: [], appealed: true }, 'Hints shown, then appealed'],
    [{ kind: 'revealed', points: [] }, 'Points revealed'],
    [{ kind: 'unknown' }, 'Result not saved'],
  ] as [RoundOutcome, string][])('round %j is "%s"', (o, label) => expect(roundLabel(o)).toBe(label));
});

describe('SessionRecord', () => {
  it('lists every round, run and follow-up answer, collapsed', async () => {
    vi.spyOn(api, 'record').mockResolvedValue(record);
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByRole('heading', { name: 'Record' })).toBeTruthy();
    for (const s of ['Round 1 · Hints shown', 'Round 2 · Passed', 'Run 1 · 1 of 1 tests failed', 'Run 2 · Passed (1/1)']) expect(summary(s)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Follow-up 1 (code)' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Follow-up 2 (discussion)' })).toBeTruthy();
    document.querySelectorAll('details').forEach((d) => expect(d.open).toBe(false));

    await userEvent.click(summary('Round 1 · Hints shown'));
    const round1 = summary('Round 1 · Hints shown').parentElement!;
    expect(within(round1).getByText('HINT-ONE')).toBeTruthy();
    expect(within(round1).getByRole('img', { name: 'Whiteboard, round 1' })).toBeTruthy();

    const run1 = summary('Run 1 · 1 of 1 tests failed').parentElement!;
    expect(within(run1).getByText('BAD')).toBeTruthy();
    expect(within(run1).getByRole('link', { name: 'Log' }).getAttribute('href')).toMatch(/\/files\/sim-attempt-1\.log$/);
    expect(within(run1).queryByRole('link', { name: 'Waveform' })).toBeNull();
    const run2 = summary('Run 2 · Passed (1/1)').parentElement!;
    expect(within(run2).getByRole('link', { name: 'Waveform' }).getAttribute('href')).toMatch(/\/files\/sim-attempt-2\.vcd$/);

    expect(summary('Run 1 · Passed (2/2)')).toBeTruthy();
    expect(screen.getByText('FU-CODE')).toBeTruthy();
    expect(screen.getByText('my notes')).toBeTruthy();
    expect(screen.getByText('my answer')).toBeTruthy();
    expect(screen.getByText('No answer.')).toBeTruthy();
  });

  it('a run without its code file says so', async () => {
    vi.spyOn(api, 'record').mockResolvedValue({ ...record, rtl: [{ attempt: 1, file: 'rtl-attempt-1.sv' }] });
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByText('Code file missing.')).toBeTruthy();
    expect(summary('Run 1 · No saved result')).toBeTruthy();
  });

  it('shows the error when the record cannot load', async () => {
    vi.spyOn(api, 'record').mockRejectedValue(new Error('boom'));
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByText('boom')).toBeTruthy();
  });
});
