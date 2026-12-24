import { useEffect, useRef, useState } from 'react';
import type { SessionView } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { Markdown } from '../lib/markdown.tsx';
import { once } from '../lib/once.ts';
import { useRecord } from '../lib/useRecord.ts';
import { DockActions } from './ActionDock.tsx';
import { LintWarnings } from './LintWarnings.tsx';
import { PassedCode } from './PassedCode.tsx';
import { MAX_ROUNDS } from './HintPanel.tsx';
import { WhiteboardSheet } from './WhiteboardSheet.tsx';

/** An open self-check, in any of the three phases: the questions or the points, beside the submitted work. */
export function SelfCheck({ view, onView }: { view: SessionView; onView: (v: SessionView) => void }) {
  const check = view.check!;
  const { id, phase } = view.state;
  const { round } = view.state.whiteboard;
  const isWhiteboard = phase === 'whiteboard';
  const isReview = phase === 'review';
  const followup = isWhiteboard || isReview ? undefined : view.currentFollowup;
  const [met, setMet] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  // The points can sit below the editor, the answer or the drawing, where the user would finish without seeing them.
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (check.step === 'points') card.current?.scrollIntoView({ block: 'nearest' });
  }, [check.step]);

  /** `stays`: the view that comes back keeps this component, so the buttons have to work again. */
  async function send(request: () => Promise<SessionView>, stays = false) {
    if (busy.current) return; // a second press lands before React has disabled the button
    busy.current = true;
    setPending(true);
    setError(null);
    const release = () => {
      busy.current = false;
      setPending(false);
    };
    try {
      onView(await request());
      if (stays) release();
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 409) await api.getSession(id).then(onView, () => {});
      release();
    }
  }

  const finish = () => send(() => api.finishCheck(id, { phase, ...(isWhiteboard ? { round } : {}), met }));
  const noFollowupLeft = isReview ? view.problem.followupCount === 0 : followup?.index === view.problem.followupCount - 1;
  const tick = (point: string, on: boolean) => setMet((m) => (on ? [...m, point] : m.filter((p) => p !== point)));

  return (
    <div className="phase">
      {isReview && <PassedCode view={view} />}
      {followup && (
        <div className="prompt">
          <h2>{followup.title}</h2>
          <Markdown text={followup.prompt} />
          <p className="label">Your answer</p>
          <p className="prose">{check.step === 'points' && check.answer}</p>
        </div>
      )}
      {check.step === 'questions' ? (
        <div className="hints" ref={card}>
          <h3>{`Check your plan · round ${round} of ${MAX_ROUNDS}`}</h3>
          <p>Can your plan answer these?</p>
          <ul>
            {check.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="results" ref={card}>
          <h3>{isWhiteboard ? 'Key points' : isReview ? 'Review points' : 'Reference points'}</h3>
          <p>{`Tick only what your ${isWhiteboard ? 'plan really shows' : isReview ? 'code really does' : 'answer really says'}.`}</p>
          <ul className="checklist">
            {check.points.map((p) => (
              <li key={p.id}>
                <label>
                  <input type="checkbox" checked={met.includes(p.id)} onChange={(e) => tick(p.id, e.target.checked)} />
                  <span>
                    {p.level && <span className="label">{p.level}</span>} {p.point}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isWhiteboard && <SubmittedPlan sessionId={id} round={round} />}
      {isReview && <LintWarnings warnings={view.state.rtl.lintWarnings} />}
      <DockActions>
        {error && <span className="error">{error}</span>}
        {check.step === 'questions' ? (
          <>
            <button className="secondary" onClick={once(() => send(() => api.revise(id, round)))} disabled={pending}>Revise my plan</button>
            <button onClick={once(() => send(() => api.showPoints(id, round), true))} disabled={pending}>Show the key points</button>
          </>
        ) : (
          <button onClick={once(finish)} disabled={pending}>{isWhiteboard ? 'Continue to RTL' : noFollowupLeft ? 'See summary' : 'Continue'}</button>
        )}
      </DockActions>
    </div>
  );
}

/** The whiteboard round under check, as submitted. */
function SubmittedPlan({ sessionId, round }: { sessionId: string; round: number }) {
  const { record, error } = useRecord(sessionId);
  const submitted = record?.whiteboard.find((r) => r.round === round);
  const missing = error ?? (record && !submitted ? 'the round is missing' : null);
  if (missing !== null) return <p className="error">{`Your plan could not be loaded: ${missing}`}</p>;
  if (!submitted) return <p className="muted">Loading your plan…</p>;
  return <WhiteboardSheet sessionId={sessionId} round={submitted} />;
}
