import type { RoundOutcome, RunRecord, RunSummary } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { failedRunText } from '../lib/failedRun.ts';
import { Markdown } from '../lib/markdown.tsx';
import { useRecord } from '../lib/useRecord.ts';
import { WhiteboardSheet } from './WhiteboardSheet.tsx';

export function runLabel(r?: RunSummary): string {
  if (!r) return 'No saved result';
  switch (r.status) {
    case 'pass':
      return `Passed (${r.passed}/${r.total})`;
    case 'fail':
      if (r.total === 0) return 'Failed';
      return r.passed < r.total ? `${r.total - r.passed} of ${r.total} tests failed` : failedRunText(0, r.total);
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
      return 'Points missed';
    case 'checking':
      return 'Being checked';
    case 'unknown':
      return 'Result not saved';
  }
}

/** The last testbench run of a code phase: its result, code, and log and waveform links. */
function LastRun({ sessionId, runs }: { sessionId: string; runs: RunRecord[] }) {
  const r = runs.at(-1);
  if (!r) return <p className="muted">No testbench runs.</p>;
  return (
    <div className="record-item">
      <p className="record-head">{`Run ${r.attempt} · ${runLabel(r.result)}`}</p>
      {r.code !== undefined ? <pre className="record-code">{r.code}</pre> : <p className="muted">Code file missing.</p>}
      {(r.log || r.vcd) && (
        <p className="record-links">
          {r.log && (
            <a href={api.fileUrl(sessionId, r.log)} target="_blank" rel="noopener noreferrer">Log</a>
          )}
          {r.vcd && <a href={api.fileUrl(sessionId, r.vcd)}>Waveform</a>}
        </p>
      )}
    </div>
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

/** What the user ended a session with: the last whiteboard round, the last testbench run, and each follow-up with its question once answered. */
export function SessionRecord({ sessionId }: { sessionId: string }) {
  const { record, error } = useRecord(sessionId);
  const lastRound = record?.whiteboard.at(-1);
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
          {lastRound ? (
            <div className="record-item">
              <p className="record-head">{`Round ${lastRound.round} · ${roundLabel(lastRound.outcome)}`}</p>
              <WhiteboardSheet sessionId={sessionId} round={lastRound} />
              {lastRound.outcome.kind === 'hints' && <List title="Hints shown after this round" items={lastRound.outcome.hints} />}
              {lastRound.outcome.kind === 'revealed' && <List title="Points missed" items={lastRound.outcome.points} />}
            </div>
          ) : (
            <p className="muted">No whiteboard was submitted.</p>
          )}

          <h3>RTL</h3>
          <LastRun sessionId={sessionId} runs={record.rtl} />

          {record.followups.map((f) => (
            <div key={f.index}>
              <h3>{`Follow-up ${f.index + 1} (${f.type})${f.question ? `: ${f.question.title}` : ''}`}</h3>
              {f.question && (
                <div className="prompt">
                  <Markdown text={f.question.prompt} />
                </div>
              )}
              {f.type === 'code' ? (
                <>
                  <LastRun sessionId={sessionId} runs={f.runs} />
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
