import { useRef, useState } from 'react';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { loadDraft, saveDraft } from '../lib/drafts.ts';
import { runShortcutKeys, runShortcutLabel } from '../lib/platform.ts';
import { Markdown } from '../lib/markdown.tsx';
import { once } from '../lib/once.ts';
import { DockActions } from './ActionDock.tsx';
import { RtlEditor } from './RtlEditor.tsx';
import { TestResults } from './TestResults.tsx';

/** What to show after a follow-up is finished, before the user moves on. */
export interface FollowupAck { kind: 'followup'; index: number; title: string; type: 'code' | 'discussion'; sim?: SimResult }

interface Props {
  view: SessionView;
  onView: (v: SessionView) => void;
  onFinished: (v: SessionView, ack: FollowupAck) => void;
  setWaiting: (w: boolean) => void;
  /** Told about each run that leaves the follow-up open. */
  onSim?: (s: SimResult) => void;
}

export function FollowupPhase({ view, onView, onFinished, setWaiting, onSim }: Props) {
  const cf = view.currentFollowup!;
  const id = view.state.id;
  const [code, setCode] = useState(() => loadDraft(id, `followup-${cf.index}`) ?? cf.starterCode ?? '');
  const [notes, setNotes] = useState(() => loadDraft(id, `followup-${cf.index}-notes`) ?? '');
  const [answer, setAnswer] = useState(() => loadDraft(id, `followup-${cf.index}`) ?? '');
  const [sim, setSim] = useState<SimResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const isCode = cf.type === 'code';
  const busy = useRef(false);

  // Shared by the Run button, Cmd/Ctrl+Enter, the discussion Submit and Retry; the ref stops a second press in the same tick.
  async function submit() {
    if (busy.current) return;
    if (isCode && !code.trim()) return;
    busy.current = true;
    setPending(true);
    setError(null);
    if (!isCode && !view.selfGraded) setWaiting(true);
    try {
      const r = await api.submitFollowup(id, cf.index, isCode ? { code, notes } : { answer });
      if (r.sim) setSim(r.sim);
      if (r.view.state.phase !== view.state.phase) onFinished(r.view, { kind: 'followup', index: cf.index, title: cf.title, type: cf.type, sim: r.sim });
      else {
        onView(r.view);
        if (r.sim) onSim?.(r.sim);
      }
    } catch (e) {
      const aiFailed = e instanceof ApiError && e.status === 502;
      setError({ message: aiFailed ? 'AI grading failed' : (e as Error).message, retry: aiFailed });
      // After a conflict, or a failed AI call (the server then keeps the clock paused), reload the session
      // before the timer stops waiting, so it never appears to run.
      if (e instanceof ApiError && (e.status === 409 || aiFailed)) await api.getSession(id).then(onView, () => {});
    } finally {
      busy.current = false;
      setPending(false);
      if (!isCode) setWaiting(false);
    }
  }

  async function giveUp() {
    if (!window.confirm('Give up on this follow-up? It is recorded as not passed and the session moves on.')) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      onView(await api.giveUp(id, `followup-${cf.index}`));
    } catch (e) {
      setError({ message: (e as Error).message, retry: false });
      if (e instanceof ApiError && e.status === 409) await api.getSession(id).then(onView, () => {});
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const resetToStarter = () => {
    if (!window.confirm('Replace your code with the starter? The code in the editor now will be lost.')) return;
    const starter = cf.starterCode ?? '';
    setCode(starter);
    saveDraft(id, `followup-${cf.index}`, starter);
  };

  const fs = view.state.followups[cf.index];
  return (
    <div className="phase">
      <div className="prompt">
        <h2>{cf.title}</h2>
        <Markdown text={cf.prompt} />
      </div>
      {isCode ? (
        <>
          <RtlEditor
            value={code}
            onChange={(v) => {
              setCode(v);
              saveDraft(id, `followup-${cf.index}`, v);
            }}
            onRun={isCode ? submit : undefined}
            height="100%"
            fileName={cf.topModule && `${cf.topModule}.sv`}
          />
          {sim && <TestResults sim={sim} sessionId={id} run={fs?.attempts} />}
          <label className="block">
            Design notes (optional)
            <textarea
              rows={4}
              value={notes}
              placeholder="Anything the testbench cannot see: CDC reasoning, constraints, what you would check in a real flow"
              onChange={(e) => {
                setNotes(e.target.value);
                saveDraft(id, `followup-${cf.index}-notes`, e.target.value);
              }}
            />
          </label>
          <DockActions>
            {error && <span className="error">{error.message}</span>}
            <span className="muted">Runs so far: {fs?.attempts ?? 0}</span>
            <button className="secondary" onClick={giveUp} disabled={pending}>Give up</button>
            <button className="secondary" onClick={resetToStarter} disabled={pending}>Reset to starter</button>
            <button onClick={once(submit)} disabled={pending || !code.trim()} aria-keyshortcuts={runShortcutKeys()}>
              {pending ? 'Running…' : <>Run testbench <kbd aria-hidden="true">{runShortcutLabel()}</kbd></>}
            </button>
          </DockActions>
        </>
      ) : (
        <>
          <label className="block">
            Answer
            <textarea
              rows={10}
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                saveDraft(id, `followup-${cf.index}`, e.target.value);
              }}
            />
          </label>
          <DockActions>
            {error && (
              <span className="error">
                {error.message}
                {error.retry && (
                  <>
                    {' — '}
                    <button className="secondary" onClick={submit} disabled={pending}>Retry</button>
                  </>
                )}
              </span>
            )}
            <span className="muted">{view.selfGraded ? 'One answer, then you check it.' : 'Graded once.'}</span>
            <button onClick={submit} disabled={pending || !answer.trim()}>{pending ? (view.selfGraded ? 'Saving…' : 'Grading…') : 'Submit'}</button>
          </DockActions>
        </>
      )}
    </div>
  );
}

/** A finished follow-up: the passing run, or the discussion score, feedback, and reference points. */
export function FollowupResult({ view, ack, onContinue }: { view: SessionView; ack: FollowupAck; onContinue: () => void }) {
  const f = view.state.followups[ack.index];
  return (
    <div className="phase">
      <h2>
        Follow-up {ack.index + 1}: {ack.title}
      </h2>
      {ack.type === 'code' ? (
        <>
          {ack.sim && <TestResults sim={ack.sim} sessionId={view.state.id} run={f.attempts} />}
          <p className="muted">
            Passed after {f.attempts} run{f.attempts === 1 ? '' : 's'}.
          </p>
        </>
      ) : (
        <div className="results">
          <h3>Score: {f.score !== undefined ? `${f.score}/5` : '—'}</h3>
          {f.feedback && <p className="prose">{f.feedback}</p>}
          {f.referencePoints && f.referencePoints.length > 0 && (
            <>
              <h4>Reference points</h4>
              <ul>
                {f.referencePoints.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <DockActions>
        <button onClick={onContinue}>{view.state.phase === 'done' ? 'See summary' : 'Continue'}</button>
      </DockActions>
    </div>
  );
}
