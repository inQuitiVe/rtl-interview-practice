import { render, screen } from '@testing-library/react';
import { TestResults } from '../../web/src/components/TestResults.tsx';

describe('TestResults', () => {
  it('test results: compile log, first failure, timeout', () => {
    const { rerender } = render(<TestResults sim={{ status: 'compile_error', tests: [], log: '%Error: x' }} />);
    expect(screen.getByText('%Error: x')).toBeTruthy();
    rerender(<TestResults sim={{ status: 'fail', log: '', tests: [{ name: 'fill', passed: false, cycle: 42, expected: '0x1', got: '0x0' }] }} />);
    expect(screen.getByText(/fill.*cycle 42.*expected 0x1.*got 0x0/)).toBeTruthy();
    rerender(<TestResults sim={{ status: 'timeout', tests: [], log: '' }} />);
    expect(screen.getByText('Simulation timed out')).toBeTruthy();
  });

  it('links the waveform only when it knows the session', () => {
    const sim = { status: 'pass' as const, tests: [{ name: 't', passed: true }], log: '', vcdPath: 'followup-01/sim-attempt-2.vcd' };
    const { rerender } = render(<TestResults sim={sim} />);
    expect(screen.queryByText('Download waveform (VCD)')).toBeNull();
    rerender(<TestResults sim={sim} sessionId="2026-12-07T100000_mini" />);
    expect(screen.getByText('Download waveform (VCD)').getAttribute('href')).toBe('/api/sessions/2026-12-07T100000_mini/files/followup-01/sim-attempt-2.vcd');
    expect(screen.getByText('All tests passed (1)')).toBeTruthy();
  });
});
