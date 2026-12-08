import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.ts';
import { phaseLabel } from '../components/PhaseTimer.tsx';
import { flagLabel, groupSessionsByProblem, type ProblemHistory } from '../lib/history.ts';
import { formatElapsed } from '../lib/timer.ts';

export function HistoryPage() {
  const [groups, setGroups] = useState<ProblemHistory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Per problem: a delete in progress, and the server's message if one failed.
  const [deleting, setDeleting] = useState<Record<string, boolean>>({});
  const [deleteErrors, setDeleteErrors] = useState<Record<string, string>>({});

  const load = () => api.listSessions().then((list) => setGroups(groupSessionsByProblem(list)), (e: Error) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  async function deleteRecords(g: ProblemHistory) {
    const n = g.sessions.length;
    const question = n === 1 ? `Delete the only attempt of ${g.title}?` : `Delete all ${n} attempts of ${g.title}?`;
    if (!window.confirm(`${question} Its best time and history will be cleared. The files are moved to sessions/_deleted/.`)) return;
    setDeleting((d) => ({ ...d, [g.problemId]: true }));
    setDeleteErrors(({ [g.problemId]: _, ...rest }) => rest);
    try {
      await api.deleteProblemSessions(g.problemId);
      await load();
    } catch (e) {
      setDeleteErrors((m) => ({ ...m, [g.problemId]: (e as Error).message }));
    } finally {
      setDeleting(({ [g.problemId]: _, ...rest }) => rest);
    }
  }

  return (
    <section>
      <h1>History</h1>
      {error && <p className="error">{error}</p>}
      {!groups && !error && <p>Loading…</p>}
      {groups?.length === 0 && (
        <p>
          No sessions yet. Start one from <Link to="/">Problems</Link>.
        </p>
      )}
      {groups?.map((g) => (
        <div key={g.problemId} className="history-group">
          <div className="history-head">
            <h2>{g.title}</h2>
            <button className="secondary" onClick={() => void deleteRecords(g)} disabled={deleting[g.problemId] ?? false}>
              Delete records
            </button>
          </div>
          {deleteErrors[g.problemId] && <p className="error">{deleteErrors[g.problemId]}</p>}
          <p className="muted">
            {g.sessions.length} session{g.sessions.length === 1 ? '' : 's'} · best finished time {g.bestTotalMs !== undefined ? formatElapsed(g.bestTotalMs) : '—'}
          </p>
          <table className="list">
            <thead>
              <tr>
                <th>Started</th>
                <th>Total time</th>
                <th>Status</th>
                <th>Whiteboard rounds</th>
                <th>RTL runs</th>
                <th>Flags</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {g.sessions.map((s) => {
                const done = s.phase === 'done';
                const best = done && s.totalActiveMs === g.bestTotalMs;
                const path = `/session/${encodeURIComponent(s.id)}`;
                return (
                  <tr key={s.id} className={best ? 'best' : undefined}>
                    <td>{new Date(s.createdAt).toLocaleString()}</td>
                    <td>
                      {formatElapsed(s.totalActiveMs)} {best && <span className="badge easy">best</span>}
                    </td>
                    <td>{done ? 'Done' : `In progress (${phaseLabel(s.phase)})`}</td>
                    <td>{s.whiteboardRounds}</td>
                    <td>{s.rtlAttempts}</td>
                    <td>
                      {s.flags.map((f) => (
                        <span key={f} className="badge flag">{flagLabel(f)}</span>
                      ))}
                    </td>
                    <td>{done ? <Link to={`${path}/summary`}>Summary</Link> : <Link to={path}>Resume</Link>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
