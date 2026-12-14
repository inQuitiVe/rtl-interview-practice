import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { SessionView } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { SessionRecord } from '../components/SessionRecord.tsx';
import { SummaryView } from '../components/SummaryView.tsx';

export function SummaryPage() {
  const { id = '' } = useParams();
  const [view, setView] = useState<SessionView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setView(null);
    setError(null);
    api.getSession(id).then(setView, (e: Error) => setError(e.message));
  }, [id]);

  if (error) return <p className="error">{error}</p>;
  if (!view) return <p>Loading…</p>;
  const title = view.problem.meta.title;
  if (view.state.phase !== 'done') {
    return (
      <section>
        <h1>{title}</h1>
        <p>This session is not finished yet.</p>
        <Link to={`/session/${encodeURIComponent(id)}`}>Resume</Link>
      </section>
    );
  }
  return (
    <section className="summary-page">
      <h1>{title}: summary</h1>
      <SummaryView view={view} />
      <SessionRecord sessionId={id} />
      <p className="actions">
        <Link to="/">Problems</Link>
        <Link to="/history">History</Link>
      </p>
    </section>
  );
}
