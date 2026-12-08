import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { SessionView, SimResult } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { HintPanel } from '../components/HintPanel.tsx';
import { PhaseTimer } from '../components/PhaseTimer.tsx';
import { RtlPhase } from '../components/RtlPhase.tsx';
import { WhiteboardPhase } from '../components/WhiteboardPhase.tsx';
import { Markdown } from '../lib/markdown.tsx';

export function SessionPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<SessionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [lastSim, setLastSim] = useState<SimResult | null>(null);

  useEffect(() => {
    setView(null);
    setError(null);
    api.getSession(id).then(setView, (e: Error) => setError(e.message));
  }, [id]);

  const phase = view?.state.phase;
  useEffect(() => {
    if (phase === 'done') navigate(`/session/${encodeURIComponent(id)}/summary`, { replace: true });
  }, [phase, id, navigate]);

  if (error) return <p className="error">{error}</p>;
  if (!view) return <p>Loading…</p>;

  const { meta } = view.problem;
  // Statements open with their own "# Title"; the page header already shows it.
  const statement = view.problem.statement.replace(/^#\s+(.*)\n/, (line, title: string) => (title.trim() === meta.title ? '' : line));
  const wb = view.state.whiteboard;
  let body;
  if (phase === 'whiteboard') {
    body = <WhiteboardPhase key={id} view={view} onView={setView} setWaiting={setWaiting} />;
  } else if (phase === 'rtl') {
    body = (
      <>
        {wb.revealedPoints.length > 0 && <HintPanel wb={wb} onAppeal={() => {}} />}
        <RtlPhase key={id} view={view} onView={setView} lastSim={lastSim} onSim={setLastSim} />
      </>
    );
  } else if (phase === 'done') {
    body = null;
  } else {
    body = <p>Not built yet.</p>;
  }

  return (
    <div className="session">
      <aside className="statement">
        <h1>{meta.title}</h1>
        <p className="muted">
          <span className={`badge ${meta.difficulty}`}>{meta.difficulty}</span> {meta.tags.join(', ')} · suggested {meta.suggestedMinutes} min
        </p>
        <Markdown text={statement} />
      </aside>
      <section className="work">
        <PhaseTimer view={view} waiting={waiting} />
        {body}
      </section>
    </div>
  );
}
