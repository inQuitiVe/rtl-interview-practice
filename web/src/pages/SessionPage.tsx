import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { FollowupPhase, FollowupResult, type FollowupAck } from '../components/FollowupPhase.tsx';
import { HintPanel } from '../components/HintPanel.tsx';
import { PhaseTimer } from '../components/PhaseTimer.tsx';
import { ReviewPhase, ReviewResult } from '../components/ReviewPhase.tsx';
import { RtlPhase } from '../components/RtlPhase.tsx';
import { WhiteboardPhase } from '../components/WhiteboardPhase.tsx';
import { WhiteboardReference } from '../components/WhiteboardReference.tsx';
import { Markdown } from '../lib/markdown.tsx';

export function SessionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<SessionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [lastSim, setLastSim] = useState<SimResult | null>(null);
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
          if (r.away && active) api.getSession(id).then((v) => active && setView(v), () => {});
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

  if (error) return <p className="error">{error}</p>;
  if (!view) return <p>Loading…</p>;

  const { meta } = view.problem;
  // Statements open with their own "# Title"; the page header already shows it.
  const statement = view.problem.statement.replace(/^#\s+(.*)\n/, (line, title: string) => (title.trim() === meta.title ? '' : line));
  const wb = view.state.whiteboard;
  const finish = (v: SessionView, a: { kind: 'review' } | FollowupAck) => {
    setView(v);
    setAck(a);
  };
  let body;
  if (ack?.kind === 'review') {
    body = <ReviewResult view={view} onContinue={() => setAck(null)} />;
  } else if (ack?.kind === 'followup') {
    body = <FollowupResult view={view} ack={ack} onContinue={() => setAck(null)} />;
  } else if (phase === 'whiteboard') {
    body = <WhiteboardPhase key={id} view={view} onView={setView} setWaiting={setWaiting} />;
  } else if (phase === 'rtl') {
    body = (
      <>
        {wb.revealedPoints.length > 0 && <HintPanel wb={wb} onAppeal={() => {}} />}
        <RtlPhase key={id} view={view} onView={setView} lastSim={lastSim} onSim={setLastSim} />
      </>
    );
  } else if (phase === 'review') {
    body = <ReviewPhase view={view} onReviewed={(v) => finish(v, { kind: 'review' })} onView={setView} setWaiting={setWaiting} lastSim={lastSim} />;
  } else if (phase?.startsWith('followup-') && view.currentFollowup) {
    body = <FollowupPhase key={phase} view={view} onView={setView} onFinished={finish} setWaiting={setWaiting} />;
  } else {
    body = null; // 'done': the effect above opens the summary
  }

  return (
    <div className="session">
      <aside className="statement">
        <h1>{meta.title}</h1>
        <p className="muted">
          <span className={`badge ${meta.difficulty}`}>{meta.difficulty}</span> {meta.tags.join(', ')} · suggested {meta.suggestedMinutes} min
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
      <section className="work">
        <PhaseTimer view={view} waiting={waiting} />
        {body}
      </section>
    </div>
  );
}
