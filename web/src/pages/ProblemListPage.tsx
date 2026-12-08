import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Difficulty, ProblemSummary } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { allTags, filterAndSortProblems, type ProblemSort } from '../lib/problemList.ts';
import { formatElapsed } from '../lib/timer.ts';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export function ProblemListPage() {
  const navigate = useNavigate();
  const [problems, setProblems] = useState<ProblemSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tag, setTag] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [sort, setSort] = useState<ProblemSort>('never-attempted');
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    api.listProblems().then(setProblems, (e: Error) => setError(e.message));
  }, []);

  const shown = useMemo(
    () => (problems ? filterAndSortProblems(problems, { tag: tag || undefined, difficulty: difficulty || undefined, sort }) : []),
    [problems, tag, difficulty, sort],
  );

  async function start(problemId: string) {
    setStarting(problemId);
    setError(null);
    try {
      const v = await api.startSession(problemId);
      navigate(`/session/${encodeURIComponent(v.state.id)}`);
    } catch (e) {
      setError((e as Error).message);
      setStarting(null);
    }
  }

  return (
    <section>
      <h1>Problems</h1>
      <div className="filters">
        <label>
          Tag
          <select value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All</option>
            {allTags(problems ?? []).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Difficulty
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty | '')}>
            <option value="">All</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as ProblemSort)}>
            <option value="never-attempted">Never attempted first</option>
            <option value="least-recent">Least recently practiced</option>
          </select>
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      {!problems && !error && <p>Loading…</p>}
      {problems && (
        <table className="list">
          <thead>
            <tr>
              <th>Problem</th>
              <th>Difficulty</th>
              <th>Tags</th>
              <th>Attempts</th>
              <th>Last practiced</th>
              <th>Best time</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.meta.id}>
                <td>{p.meta.title}</td>
                <td><span className={`badge ${p.meta.difficulty}`}>{p.meta.difficulty}</span></td>
                <td>{p.meta.tags.join(', ')}</td>
                <td>{p.attempts}</td>
                <td>{p.lastPracticedAt ? new Date(p.lastPracticedAt).toLocaleDateString() : 'never'}</td>
                <td>{p.bestTotalMs !== undefined ? formatElapsed(p.bestTotalMs) : '—'}</td>
                <td>
                  <button onClick={() => start(p.meta.id)} disabled={starting !== null}>
                    {starting === p.meta.id ? 'Starting…' : 'Start'}
                  </button>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={7}>No problems match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}
