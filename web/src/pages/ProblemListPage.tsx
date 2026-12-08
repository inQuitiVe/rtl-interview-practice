import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Difficulty, ProblemSummary, TodayPicks } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { TodayBanner } from '../components/TodayBanner.tsx';
import { ProblemCard } from '../components/ProblemCard.tsx';
import { allCompanies, allTags, filterAndSortProblems, type ProblemSort } from '../lib/problemList.ts';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export function ProblemListPage() {
  const navigate = useNavigate();
  const [problems, setProblems] = useState<ProblemSummary[] | null>(null);
  const [picks, setPicks] = useState<TodayPicks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tag, setTag] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [company, setCompany] = useState('');
  const [sort, setSort] = useState<ProblemSort>('never-attempted');
  const [starting, setStarting] = useState<string | null>(null);
  const now = Date.now();

  useEffect(() => {
    api.listProblems().then(setProblems, (e: Error) => setError(e.message));
    api.today().then(setPicks, () => {});
  }, []);

  const shown = useMemo(
    () => (problems ? filterAndSortProblems(problems, { tag: tag || undefined, difficulty: difficulty || undefined, company: company || undefined, sort }) : []),
    [problems, tag, difficulty, company, sort],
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
    <section className="problem-page">
      {problems && picks && <TodayBanner problems={problems} picks={picks} now={now} onStart={start} starting={starting} />}
      <h2>All problems</h2>
      <div className="filters">
        <div role="group" aria-label="Difficulty" className="chips">
          {(['', ...DIFFICULTIES] as const).map((d) => (
            <button
              key={d || 'all'}
              type="button"
              className={`chip${difficulty === d ? ' on' : ''}`}
              aria-pressed={difficulty === d}
              onClick={() => setDifficulty(d)}
            >
              {d === '' ? 'All' : d.charAt(0).toUpperCase() + d.slice(1)}
            </button>
          ))}
        </div>
        <div className="filter-selects">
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
            Company
            <select value={company} onChange={(e) => setCompany(e.target.value)}>
              <option value="">All</option>
              {allCompanies(problems ?? []).map((c) => (
                <option key={c} value={c}>{c}</option>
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
      </div>
      {error && <p className="error">{error}</p>}
      {!problems && !error && <p>Loading…</p>}
      {problems && (
        <div className="card-grid">
          {shown.map((p) => (
            <ProblemCard key={p.meta.id} problem={p} now={now} onStart={start} starting={starting} />
          ))}
          {shown.length === 0 && <p>No problems match these filters.</p>}
        </div>
      )}
    </section>
  );
}
