import type { SimResult, TestCaseResult } from '../../../shared/types.ts';
import { api } from '../api.ts';

const describeFailure = (t: TestCaseResult): string =>
  [t.name, t.cycle !== undefined ? `cycle ${t.cycle}` : '', t.expected !== undefined ? `expected ${t.expected}` : '', t.got !== undefined ? `got ${t.got}` : '']
    .filter(Boolean)
    .join(' · ');

/** Testbench outcome: raw compile log, failing tests with the first failing cycle, or a timeout. */
export function TestResults({ sim, sessionId }: { sim: SimResult; sessionId?: string }) {
  const failed = sim.tests.filter((t) => !t.passed);
  return (
    <div className={`results ${sim.status}`}>
      {sim.status === 'pass' && <p className="ok">All tests passed ({sim.tests.length})</p>}
      {sim.status === 'compile_error' && (
        <>
          <p className="error">Compile error</p>
          <pre>{sim.log}</pre>
        </>
      )}
      {sim.status === 'timeout' && (
        <>
          <p className="error">Simulation timed out</p>
          <p className="muted">The testbench did not finish in time. Look for a handshake that never completes or a combinational loop.</p>
        </>
      )}
      {sim.status === 'fail' && (
        <>
          <p className="error">
            {failed.length} of {sim.tests.length} tests failed
          </p>
          <ul>
            {failed.map((t) => (
              <li key={t.name}>
                <code>{describeFailure(t)}</code>
              </li>
            ))}
          </ul>
          {sim.tests.length === 0 && <p className="muted">The testbench reported no results; it may have stopped early.</p>}
        </>
      )}
      {sessionId && sim.vcdPath && (
        <p>
          <a href={api.fileUrl(sessionId, sim.vcdPath)}>Download waveform (VCD)</a>
        </p>
      )}
      {sim.status !== 'compile_error' && sim.log.trim() && (
        <details>
          <summary>Simulation log</summary>
          <pre>{sim.log}</pre>
        </details>
      )}
    </div>
  );
}
