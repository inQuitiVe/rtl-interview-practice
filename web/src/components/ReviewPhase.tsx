import { useState } from 'react';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { LintWarnings } from './LintWarnings.tsx';
import { TestResults } from './TestResults.tsx';

interface Props { view: SessionView; onReviewed: (v: SessionView) => void; onView: (v: SessionView) => void; setWaiting: (w: boolean) => void; lastSim: SimResult | null }

/** The RTL passed; the user asks for the AI code review when ready. */
export function ReviewPhase({ view, onReviewed, onView, setWaiting, lastSim }: Props) {
  const id = view.state.id;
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

  const runs = view.state.rtl.attempts;
  return (
    <div className="phase">
      {lastSim?.status === 'pass' && <TestResults sim={lastSim} sessionId={id} />}
      <p className="muted">
        Your RTL passed the testbench after {runs} run{runs === 1 ? '' : 's'}. Next, an AI reviewer reads it for structure, coding style, and hardware intent.
      </p>
      <LintWarnings warnings={view.state.rtl.lintWarnings} />
      <div className="actions">
        <button onClick={review} disabled={pending}>{pending ? 'Reviewing…' : 'Get code review'}</button>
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
      </div>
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
      <div className="actions">
        <button onClick={onContinue}>{view.state.phase === 'done' ? 'See summary' : 'Continue'}</button>
      </div>
    </div>
  );
}
