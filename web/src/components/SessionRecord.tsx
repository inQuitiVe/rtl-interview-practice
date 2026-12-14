import type { RoundOutcome, RunRecord, RunSummary } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { useRecord } from '../lib/useRecord.ts';
import { WhiteboardSheet } from './WhiteboardSheet.tsx';

export function runLabel(r?: RunSummary): string {
  if (!r) return 'No saved result';
  switch (r.status) {
    case 'pass':
      return `Passed (${r.passed}/${r.total})`;
    case 'fail':
      return r.total > 0 ? `${r.total - r.passed} of ${r.total} tests failed` : 'Failed';
    case 'compile_error':
      return 'Compile error';
    case 'timeout':
      return 'Timed out';
  }
}

export function roundLabel(o: RoundOutcome): string {
  switch (o.kind) {
    case 'passed':
      return 'Passed';
    case 'hints':
      return o.appealed ? 'Hints shown, then appealed' : 'Hints shown';
    case 'revealed':
      return 'Points revealed';
    case 'unknown':
      return 'Result not saved';
  }
}

function Runs({ sessionId, runs }: { sessionId: string; runs: RunRecord[] }) {
  if (runs.length === 0) return <p className="muted">No testbench runs.</p>;
  return (
    <>
      {runs.map((r) => (
        <details key={r.file} className="record-item">
          <summary>{`Run ${r.attempt} · ${runLabel(r.result)}`}</summary>
          {r.code !== undefined ? <pre className="record-code">{r.code}</pre> : <p className="muted">Code file missing.</p>}
          {(r.log || r.vcd) && (
            <p className="record-links">
              {r.log && (
                <a href={api.fileUrl(sessionId, r.log)} target="_blank" rel="noopener noreferrer">Log</a>
              )}
              {r.vcd && <a href={api.fileUrl(sessionId, r.vcd)}>Waveform</a>}
            </p>
          )}
        </details>
      ))}
    </>
  );
}

const List = ({ title, items }: { title: string; items: string[] }) =>
  items.length > 0 ? (
    <>
      <h4>{title}</h4>
      <ul>
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </>
  ) : null;

/** Everything the user produced in a session, each round and run collapsed: the whiteboard rounds, the testbench runs, the follow-ups. */
export function SessionRecord({ sessionId }: { sessionId: string }) {
  const { record, error } = useRecord(sessionId);
  return (
    <section className="record">
      <h2>Record</h2>
      {error ? (
        <p className="error">{error}</p>
      ) : !record ? (
        <p>Loading record…</p>
      ) : (
        <>
          <h3>Whiteboard</h3>
          {record.whiteboard.length === 0 && <p className="muted">No whiteboard was submitted.</p>}
          {record.whiteboard.map((w) => (
            <details key={w.round} className="record-item">
              <summary>{`Round ${w.round} · ${roundLabel(w.outcome)}`}</summary>
              <WhiteboardSheet sessionId={sessionId} round={w} />
              {w.outcome.kind === 'hints' && <List title="Hints shown after this round" items={w.outcome.hints} />}
              {w.outcome.kind === 'revealed' && <List title="Points revealed" items={w.outcome.points} />}
            </details>
          ))}

          <h3>RTL</h3>
          <Runs sessionId={sessionId} runs={record.rtl} />

          {record.followups.map((f) => (
            <div key={f.index}>
              <h3>{`Follow-up ${f.index + 1} (${f.type})`}</h3>
              {f.type === 'code' ? (
                <>
                  <Runs sessionId={sessionId} runs={f.runs} />
                  {f.notes?.trim() && (
                    <>
                      <h4>Design notes</h4>
                      <p className="prose">{f.notes}</p>
                    </>
                  )}
                </>
              ) : f.answer?.trim() ? (
                <>
                  <h4>Answer</h4>
                  <p className="prose">{f.answer}</p>
                </>
              ) : (
                <p className="muted">No answer.</p>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
