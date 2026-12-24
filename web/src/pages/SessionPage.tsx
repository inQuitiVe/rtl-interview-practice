import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PhaseKey, SessionView, SimResult } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { ActionDockProvider, SessionDock } from '../components/ActionDock.tsx';
import { FollowupPhase, FollowupResult, type FollowupAck } from '../components/FollowupPhase.tsx';
import { HintPanel } from '../components/HintPanel.tsx';
import { PhaseBar } from '../components/PhaseBar.tsx';
import { ReviewPhase, ReviewResult } from '../components/ReviewPhase.tsx';
import { RtlPhase } from '../components/RtlPhase.tsx';
import { SelfCheck } from '../components/SelfCheck.tsx';
import { WhiteboardPhase } from '../components/WhiteboardPhase.tsx';
import { WhiteboardReference } from '../components/WhiteboardReference.tsx';
import { Markdown } from '../lib/markdown.tsx';

export function SessionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<SessionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  // The last testbench run, with the phase it belongs to.
  const [lastRun, setLastRun] = useState<{ sim: SimResult; phase: PhaseKey } | null>(null);
  // The server recorded a gap, and the user has not acted since.
  const [returned, setReturned] = useState(false);
  // A result the server has already moved past (review, finished follow-up), kept on screen until "Continue".
  const [ack, setAck] = useState<{ kind: 'review' } | FollowupAck | null>(null);
  // The left column after the whiteboard phase: the problem statement or the submitted whiteboard.
  const [tab, setTab] = useState<'problem' | 'whiteboard'>('problem');
  // Once opened, the whiteboard stays mounted (hidden behind Problem), so its record loads only once.
  const [whiteboardOpened, setWhiteboardOpened] = useState(false);

  useEffect(() => {
    setView(null);
    setError(null);
    setAck(null);
    setLastRun(null);
    setReturned(false);
    setTab('problem');
    setWhiteboardOpened(false);
    api.getSession(id).then(setView, (e: Error) => setError(e.message));
  }, [id]);

  // While the page is open the server hears from it every 30 seconds; an answer of "away" means the server
  // recorded a gap, so the times on screen are stale and the view is reloaded. Failures change nothing.
  const loaded = view !== null;
  useEffect(() => {
    if (!loaded) return;
    let active = true; // an answer that arrives after the page moved on must not touch it
    const beat = () => {
      api.heartbeat(id).then(
        (r) => {
          if (!r.away || !active) return;
          setReturned(true);
          api.getSession(id).then((v) => active && setView(v), () => {});
        },
        () => {},
      );
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') beat();
    };
    const timer = setInterval(beat, 30_000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id, loaded]);

  const phase = view?.state.phase;
  useEffect(() => {
    if (phase === 'done' && !ack) navigate(`/session/${encodeURIComponent(id)}/summary`, { replace: true });
  }, [phase, ack, id, navigate]);

  // The top bar is not shown on this route, so the way out has to be here.
  if (error) {
    return (
      <section>
        <p className="error">{error}</p>
        <Link to="/" className="button secondary">Back to the floorplan</Link>
      </section>
    );
  }
  if (!view) return <p>Loading…</p>;

  const { meta } = view.problem;
  // Statements open with their own "# Title"; the page header already shows it.
  const statement = view.problem.statement.replace(/^#\s+(.*)\n/, (line, title: string) => (title.trim() === meta.title ? '' : line));
  const wb = view.state.whiteboard;
  // A run counts in its own phase only, however the session left it (another tab may have); the one that passed the RTL lasts into the review.
  const current = lastRun && (lastRun.phase === phase || (phase === 'review' && lastRun.phase === 'rtl' && lastRun.sim.status === 'pass'));
  const lastSim = current ? lastRun.sim : null;
  const onSim = (sim: SimResult) => setLastRun({ sim, phase: view.state.phase });
  /** Every view an action brings back lands here; the heartbeat's own reload does not. */
  const update = (v: SessionView) => {
    setReturned(false);
    setView(v);
  };
  const finish = (v: SessionView, a: { kind: 'review' } | FollowupAck) => {
    update(v);
    setAck(a);
  };
  // The button names and texts follow the grader, which only the server's view knows. Only the view of the same
  // session is replaced, so the phase stays mounted with what was typed; a failed reload changes nothing.
  const reloadForGrader = () => {
    api.getSession(id).then((v) => setView((old) => (old?.state.id === v.state.id ? v : old)), () => {});
  };
  const moveOn = () => {
    setReturned(false);
    setAck(null);
  };
  let body;
  if (ack?.kind === 'review') {
    body = <ReviewResult view={view} onContinue={moveOn} />;
  } else if (ack?.kind === 'followup') {
    body = <FollowupResult view={view} ack={ack} onContinue={moveOn} />;
  } else if (view.check && phase) {
    // The round is in the key so that a reload that brings a later round starts with its own plan and no ticks.
    body = <SelfCheck key={`${phase}-${wb.round}`} view={view} onView={update} />;
  } else if (phase === 'whiteboard') {
    body = <WhiteboardPhase key={id} view={view} onView={update} setWaiting={setWaiting} />;
  } else if (phase === 'rtl') {
    body = (
      <>
        {wb.revealedPoints.length > 0 && <HintPanel wb={wb} onAppeal={() => {}} />}
        <RtlPhase key={id} view={view} onView={update} lastSim={lastSim} onSim={onSim} />
      </>
    );
  } else if (phase === 'review') {
    body = <ReviewPhase view={view} onReviewed={(v) => finish(v, { kind: 'review' })} onView={update} setWaiting={setWaiting} lastSim={lastSim} />;
  } else if (phase?.startsWith('followup-') && view.currentFollowup) {
    body = <FollowupPhase key={phase} view={view} onView={update} onFinished={finish} setWaiting={setWaiting} onSim={onSim} />;
  } else {
    body = null; // 'done': the effect above opens the summary
  }

  return (
    <ActionDockProvider>
      <div className="workspace">
        <PhaseBar view={view} waiting={waiting} onGraderChange={reloadForGrader} />
        <div className="panes">
          <aside className="pane statement">
            <h1>{meta.title}</h1>
            <p className="statement-meta">
              <span className={`diff ${meta.difficulty}`}>{meta.difficulty}</span>
              <span>{meta.tags.join(', ')}</span>
              <span className="num">suggested {meta.suggestedMinutes} min</span>
            </p>
            {phase === 'whiteboard' ? (
              <Markdown text={statement} />
            ) : (
              <>
                <div className="tabs" role="tablist" aria-label="Reference">
                  {(['problem', 'whiteboard'] as const).map((t) => (
                    <button key={t} type="button" role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls="reference-panel" onClick={() => {
                        setTab(t);
                        if (t === 'whiteboard') setWhiteboardOpened(true);
                      }}>
                      {t === 'problem' ? 'Problem' : 'Whiteboard'}
                    </button>
                  ))}
                </div>
                <div role="tabpanel" id="reference-panel" aria-labelledby={`tab-${tab}`}>
                  {tab === 'problem' && <Markdown text={statement} />}
                  {whiteboardOpened && (
                    <div hidden={tab !== 'whiteboard'}>
                      <WhiteboardReference sessionId={id} />
                    </div>
                  )}
                </div>
              </>
            )}
          </aside>
          <section className="pane work">{body}</section>
        </div>
        <SessionDock view={view} waiting={waiting} lastSim={ack ? ((ack.kind === 'followup' && ack.sim) || null) : lastSim} returned={returned} between={ack !== null} />
      </div>
    </ActionDockProvider>
  );
}
