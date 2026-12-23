import { useEffect, useId, useRef, useState } from 'react';
import type { SimResult, TestCaseResult } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { failedRunText } from '../lib/failedRun.ts';
import { LintWarnings } from './LintWarnings.tsx';

const describeFailure = (t: TestCaseResult): string =>
  [t.name, t.cycle !== undefined ? `cycle ${t.cycle}` : '', t.expected !== undefined ? `expected ${t.expected}` : '', t.got !== undefined ? `got ${t.got}` : '']
    .filter(Boolean)
    .join(' · ');

interface Props {
  sim: SimResult;
  /** Needed for the waveform link. */
  sessionId?: string;
  run?: number;
  /** Verilator's warnings; the Lint tab is there only when lint has run. */
  lint?: string[];
}

/** One testbench run: every test by name with the failing ones to look into, the raw log, and the lint warnings. */
export function TestResults({ sim, sessionId, run, lint }: Props) {
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  // The pane scrolls on its own, and a long prompt or editor can hold the results below its edge.
  useEffect(() => { root.current!.scrollIntoView({ block: 'nearest' }); }, [sim]);
  const [tab, setTab] = useState<'cases' | 'log' | 'lint'>('cases');
  const [selected, setSelected] = useState<number | null>(null);
  const [shown, setShown] = useState(sim);
  if (shown !== sim) {
    // A new run: back to its test cases, at its first failure.
    setShown(sim);
    setTab('cases');
    setSelected(null);
  }

  const tabs = [['cases', 'Test cases'], ['log', 'Log'], ...(lint ? [['lint', `Lint (${lint.length})`]] : [])] as ['cases' | 'log' | 'lint', string][];
  return (
    <div className={`results-pane ${sim.status}`} ref={root}>
      <div className="tabs" role="tablist" aria-label="Results">
        {tabs.map(([t, name]) => (
          <button key={t} type="button" role="tab" id={`${panelId}-${t}`} aria-selected={tab === t} aria-controls={panelId} onClick={() => setTab(t)}>{name}</button>
        ))}
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={`${panelId}-${tab}`}>
        {tab === 'cases' && <TestCases sim={sim} run={run} selected={selected} onSelect={setSelected} />}
        {tab === 'cases' && sessionId && sim.vcdPath && (
          <p><a href={api.fileUrl(sessionId, sim.vcdPath)}>Download waveform (VCD)</a></p>
        )}
        {tab === 'log' && (sim.log.trim() ? <pre>{sim.log}</pre> : <p className="muted">The log is empty.</p>)}
        {tab === 'lint' && lint && <LintWarnings warnings={lint} />}
      </div>
    </div>
  );
}

function TestCases({ sim, run, selected, onSelect }: { sim: SimResult; run?: number; selected: number | null; onSelect: (index: number) => void }) {
  const { status, tests, log } = sim;
  if (status === 'compile_error') {
    return (
      <>
        <p className="error">Compile error</p>
        <pre>{log}</pre>
      </>
    );
  }
  if (status === 'timeout') {
    return (
      <>
        <p className="error">Simulation timed out</p>
        <p className="muted">The testbench did not finish in time. Look for a handshake that never completes or a combinational loop.</p>
      </>
    );
  }
  const failed = tests.filter((t) => !t.passed).length;
  const open = selected ?? tests.findIndex((t) => !t.passed);
  const verdict = status === 'pass' ? `All ${tests.length} passed` : failedRunText(failed, tests.length);
  return (
    <>
      <p className={`verdict ${status === 'pass' ? 'ok' : 'error'}`}>{run === undefined ? verdict : `${verdict} · Run ${run}`}</p>
      <div className="cases">
        {tests.map((t, i) =>
          t.passed ? (
            <span key={i} className="case passed" role="img" aria-label={`${t.name}: passed`}>{t.name}</span>
          ) : (
            <button key={i} type="button" className="case failed" aria-label={`${t.name}: failed`} aria-pressed={i === open} onClick={() => onSelect(i)}>{t.name}</button>
          ),
        )}
      </div>
      {tests[open] && <p className="case-detail"><code>{describeFailure(tests[open])}</code></p>}
      {status === 'fail' && failed === 0 && (
        <p className="muted">
          {tests.length === 0 ? 'The testbench reported no results; it may have stopped early.' : 'The simulation ended before the testbench was done; the log may say why.'}
        </p>
      )}
    </>
  );
}
