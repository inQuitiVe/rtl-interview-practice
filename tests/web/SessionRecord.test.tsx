import { render, screen } from '@testing-library/react';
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
    {
      index: 0, type: 'code', notes: 'my notes', question: { title: 'Count to five', prompt: 'CODE-PROMPT text' },
      runs: [
        { attempt: 1, file: 'followup-01/rtl-attempt-1.sv', code: 'FU-OLD', result: { status: 'fail', passed: 1, total: 2 } },
        { attempt: 2, file: 'followup-01/rtl-attempt-2.sv', code: 'FU-CODE', result: { status: 'pass', passed: 2, total: 2 } },
      ],
    },
    { index: 1, type: 'discussion', answer: 'my answer', question: { title: 'Parameterize it', prompt: 'TALK-PROMPT text' } },
    { index: 2, type: 'discussion' },
  ],
};

afterEach(() => vi.restoreAllMocks());

describe('Record labels', () => {
  it.each([
    [{ status: 'pass', passed: 2, total: 2 }, 'Passed (2/2)'],
    [{ status: 'fail', passed: 1, total: 3 }, '2 of 3 tests failed'],
    [{ status: 'fail', passed: 0, total: 0 }, 'Failed'],
    [{ status: 'fail', passed: 2, total: 2 }, 'Stopped early after 2 passed tests'],
    [{ status: 'compile_error', passed: 0, total: 0 }, 'Compile error'],
    [{ status: 'timeout', passed: 1, total: 1 }, 'Timed out'],
    [undefined, 'No saved result'],
  ] as const)('run %j is "%s"', (r, label) => expect(runLabel(r)).toBe(label));

  it.each([
    [{ kind: 'passed' }, 'Passed'],
    [{ kind: 'hints', hints: [], appealed: false }, 'Hints shown'],
    [{ kind: 'hints', hints: [], appealed: true }, 'Hints shown, then appealed'],
    [{ kind: 'revealed', points: [] }, 'Points missed'],
    [{ kind: 'checking' }, 'Being checked'],
    [{ kind: 'unknown' }, 'Result not saved'],
  ] as [RoundOutcome, string][])('round %j is "%s"', (o, label) => expect(roundLabel(o)).toBe(label));
});

describe('SessionRecord', () => {
  it('shows only the last round and the last run, open', async () => {
    vi.spyOn(api, 'record').mockResolvedValue(record);
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByRole('heading', { name: 'Record' })).toBeTruthy();
    expect(screen.getByText('Round 2 · Passed')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Whiteboard, round 2' })).toBeTruthy();
    expect(screen.getByText('PORTS-2')).toBeTruthy();
    expect(screen.queryByText(/Round 1/)).toBeNull();
    expect(screen.queryByText('PORTS-1')).toBeNull();
    expect(screen.queryByText('HINT-ONE')).toBeNull();

    expect(screen.getByText('Run 2 · Passed (1/1)')).toBeTruthy();
    expect(screen.getByText('GOOD')).toBeTruthy();
    expect(screen.queryByText('BAD')).toBeNull();
    expect(screen.getByRole('link', { name: 'Log' }).getAttribute('href')).toMatch(/\/files\/sim-attempt-2\.log$/);
    expect(screen.getByRole('link', { name: 'Waveform' }).getAttribute('href')).toMatch(/\/files\/sim-attempt-2\.vcd$/);
    expect(document.querySelectorAll('details')).toHaveLength(0);
  });

  it('shows the hints that followed the last round', async () => {
    vi.spyOn(api, 'record').mockResolvedValue({ ...record, whiteboard: [record.whiteboard[0]] });
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByText('Round 1 · Hints shown')).toBeTruthy();
    expect(screen.getByText('HINT-ONE')).toBeTruthy();
  });

  it('shows each answered follow-up with its question, and its last run', async () => {
    vi.spyOn(api, 'record').mockResolvedValue(record);
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByRole('heading', { name: 'Follow-up 1 (code): Count to five' })).toBeTruthy();
    expect(screen.getByText('CODE-PROMPT text')).toBeTruthy();
    expect(screen.getByText('Run 2 · Passed (2/2)')).toBeTruthy();
    expect(screen.getByText('FU-CODE')).toBeTruthy();
    expect(screen.queryByText('FU-OLD')).toBeNull();
    expect(screen.getByText('my notes')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Follow-up 2 (discussion): Parameterize it' })).toBeTruthy();
    expect(screen.getByText('TALK-PROMPT text')).toBeTruthy();
    expect(screen.getByText('my answer')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Follow-up 3 (discussion)' })).toBeTruthy();
    expect(screen.getByText('No answer.')).toBeTruthy();
  });

  it('a run without its code file says so', async () => {
    vi.spyOn(api, 'record').mockResolvedValue({ ...record, rtl: [{ attempt: 1, file: 'rtl-attempt-1.sv' }] });
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByText('Code file missing.')).toBeTruthy();
    expect(screen.getByText('Run 1 · No saved result')).toBeTruthy();
  });

  it('shows the error when the record cannot load', async () => {
    vi.spyOn(api, 'record').mockRejectedValue(new Error('boom'));
    render(<SessionRecord sessionId={ID} />);
    expect(await screen.findByText('boom')).toBeTruthy();
  });
});
