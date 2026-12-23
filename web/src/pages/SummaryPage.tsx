import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ProblemSummary, SessionSummary, SessionView } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { ResultHero } from '../components/ResultHero.tsx';
import { SessionRecord } from '../components/SessionRecord.tsx';
import { SummaryView } from '../components/SummaryView.tsx';

/** A finished session: what it did to the die, then the reviewer's notes and the record of the work. */
export function SummaryPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [view, setView] = useState<SessionView | null>(null);
  const [lists, setLists] = useState<{ sessions: SessionSummary[] | null; problems: ProblemSummary[] | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    let active = true; // an answer for an id the page has left must not land
    setView(null);
    setLists(null);
    setError(null);
    setStarting(false);
    setStartError(null);
    api.getSession(id).then((v) => active && setView(v), (e: Error) => active && setError(e.message));
    // The page works without either list; the comparison or the count is then left out.
    void Promise.all([api.listSessions().catch(() => null), api.listProblems().catch(() => null)])
      .then(([sessions, problems]) => active && setLists({ sessions, problems }));
    return () => {
      active = false;
    };
  }, [id]);

  async function again(problemId: string) {
    setStarting(true);
    setStartError(null);
    try {
      const v = await api.startSession(problemId);
      navigate(`/session/${encodeURIComponent(v.state.id)}`);
    } catch (e) {
      setStartError((e as Error).message);
      setStarting(false);
    }
  }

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
  if (!lists) return <p>Loading…</p>;
  return (
    <section className="summary-page">
      <ResultHero view={view} {...lists} starting={starting} onAgain={() => void again(view.state.problemId)} />
      {startError && <p className="error">{startError}</p>}
      <SummaryView view={view} />
      <SessionRecord sessionId={id} />
    </section>
  );
}
