import { useState } from 'react';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { useRecord } from '../lib/useRecord.ts';
import { DockActions } from './ActionDock.tsx';
import { LintWarnings } from './LintWarnings.tsx';
import { RtlEditor } from './RtlEditor.tsx';
import { TestResults } from './TestResults.tsx';

interface Props { view: SessionView; onReviewed: (v: SessionView) => void; onView: (v: SessionView) => void; setWaiting: (w: boolean) => void; lastSim: SimResult | null }

/** The RTL passed: the code and its run stay on screen, and the user asks for the AI code review when ready. */
export function ReviewPhase({ view, onReviewed, onView, setWaiting, lastSim }: Props) {
  const id = view.state.id;
  const { record, error: loadError } = useRecord(id);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);

  async function review() {
    setPending(true);
    setError(null);
    setWaiting(true);
    try {
      onReviewed(await api.runReview(id));
    } catch (e) {
      const aiFailed = e instanceof ApiError && e.status === 502;
      setError({ message: aiFailed ? 'AI review failed' : (e as Error).message, retry: aiFailed });
      // After a conflict, or a failed AI call (the server then keeps the clock paused), reload the session
      // before the timer stops waiting, so it never appears to run.
      if (e instanceof ApiError && (e.status === 409 || aiFailed)) await api.getSession(id).then(onView, () => {});
    } finally {
      setPending(false);
      setWaiting(false);
    }
  }

  const { attempts: runs, lintWarnings } = view.state.rtl;
  const code = record?.rtl.at(-1)?.code;
  const missing = loadError ?? (record && code === undefined ? 'the file is missing' : null);
  return (
    <div className="phase">
      {missing !== null ? (
        <p className="error">{`Your code could not be loaded: ${missing}`}</p>
      ) : (
        <RtlEditor value={code ?? ''} onChange={() => {}} readOnly height="100%" fileName={`${view.problem.meta.topModule}.sv`} />
      )}
      {lastSim?.status === 'pass' ? (
        <TestResults sim={lastSim} sessionId={id} run={runs} lint={lintWarnings} />
      ) : (
        <div className="results-pane pass">
          <p className="verdict ok">{`Passed after ${runs} run${runs === 1 ? '' : 's'}.`}</p>
          <LintWarnings warnings={lintWarnings} />
        </div>
      )}
      <DockActions>
        {error && (
          <span className="error">
            {error.message}
            {error.retry && (
              <>
                {' — '}
                <button className="secondary" onClick={review} disabled={pending}>Retry</button>
              </>
            )}
          </span>
        )}
        <button onClick={review} disabled={pending}>{pending ? 'Reviewing…' : 'Get code review'}</button>
      </DockActions>
    </div>
  );
}

/** Shown once the review is back, until the user moves on. */
export function ReviewResult({ view, onContinue }: { view: SessionView; onContinue: () => void }) {
  const r = view.state.review;
  return (
    <div className="phase">
      <div className="results">
        <h3>Code review: {r ? `${r.score}/5` : '—'}</h3>
        {r && <p className="prose">{r.comments}</p>}
      </div>
      <LintWarnings warnings={view.state.rtl.lintWarnings} />
      <DockActions>
        <button onClick={onContinue}>{view.state.phase === 'done' ? 'See summary' : 'Continue'}</button>
      </DockActions>
    </div>
  );
}
