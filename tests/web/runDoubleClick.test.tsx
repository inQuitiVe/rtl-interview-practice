import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SessionView } from '../../shared/types.ts';
import { api } from '../../web/src/api.ts';
import { FollowupPhase } from '../../web/src/components/FollowupPhase.tsx';
import { RtlPhase } from '../../web/src/components/RtlPhase.tsx';

vi.mock('../../web/src/components/RtlEditor.tsx', () => ({ RtlEditor: () => null }));

const view = {
  state: { id: 'S1', phase: 'rtl', rtl: { attempts: 0 }, followups: [] },
  problem: { meta: { topModule: 'fifo' } },
  currentFollowup: { index: 0, id: '01-x', type: 'code', title: 'Wider', prompt: 'Make it wider.', starterCode: 'module m; endmodule' },
} as unknown as SessionView;

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** The second click of a double click lands on "Run testbench" when the check before it has just finished. */
async function clickRun(submit: unknown) {
  const run = screen.getByRole('button', { name: 'Run testbench' });
  fireEvent.click(run, { detail: 2 });
  expect(submit).not.toHaveBeenCalled();
  await userEvent.click(run);
  expect(submit).toHaveBeenCalledOnce();
}

it('a double click does not run the testbench in the RTL phase', async () => {
  const submit = vi.spyOn(api, 'submitRtl').mockReturnValue(new Promise(() => {}));
  render(<RtlPhase view={view} onView={vi.fn()} lastSim={null} onSim={vi.fn()} />);
  await clickRun(submit);
});

it('a double click does not run the testbench in a code follow-up', async () => {
  const submit = vi.spyOn(api, 'submitFollowup').mockReturnValue(new Promise(() => {}));
  render(<FollowupPhase view={view} onView={vi.fn()} onFinished={vi.fn()} setWaiting={vi.fn()} />);
  await clickRun(submit);
});
