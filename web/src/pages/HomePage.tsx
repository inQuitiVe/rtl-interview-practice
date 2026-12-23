import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Difficulty, ProblemSummary, Progress, TodayPicks } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { CellCard } from '../components/CellCard.tsx';
import { FloorplanDie } from '../components/FloorplanDie.tsx';
import { ProblemTable } from '../components/ProblemTable.tsx';
import { ProgressPanel } from '../components/ProgressPanel.tsx';
import { TodayPanel } from '../components/TodayPanel.tsx';
import { cardAnchor } from '../lib/floorplan.ts';
import { allCompanies, allTags, filterAndSortProblems, matchesFilter, type ProblemFilter, type ProblemSort } from '../lib/problemList.ts';

const STANDINGS = [['', 'All'], ['unplaced', 'Not placed'], ['hot', 'Hot']] as const;
const DIFFICULTIES = [['', 'All'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] as const;

function Chips<T extends string>({ label, options, value, onChange }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="chips">
      {options.map(([v, name]) => (
        <button key={name} type="button" className="chip" aria-pressed={value === v} onClick={() => onChange(v)}>{name}</button>
      ))}
    </div>
  );
}

function Choice({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

/** The problem bank as a chip, with the picks of the day, the progress so far and the table of all problems. */
export function HomePage() {
  const navigate = useNavigate();
  const [problems, setProblems] = useState<ProblemSummary[] | null>(null);
  const [picks, setPicks] = useState<TodayPicks | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [standing, setStanding] = useState<'' | 'unplaced' | 'hot'>('');
  const [difficulty, setDifficulty] = useState<'' | Difficulty>('');
  const [tag, setTag] = useState('');
  const [company, setCompany] = useState('');
  const [sort, setSort] = useState<ProblemSort>('never-attempted');
  const now = Date.now();

  useEffect(() => {
    api.listProblems().then(setProblems, (e: Error) => setError(e.message));
    // The home page works without the picks and the calendar.
    api.today().then(setPicks, () => {});
    api.progress().then(setProgress, () => {});
  }, []);

  const filter: ProblemFilter = useMemo(
    () => ({ query, standing: standing || undefined, difficulty: difficulty || undefined, tag: tag || undefined, company: company || undefined, sort }),
    [query, standing, difficulty, tag, company, sort],
  );
  const shown = useMemo(() => filterAndSortProblems(problems ?? [], filter), [problems, filter]);
  const dimmed = useMemo(() => new Set((problems ?? []).filter((p) => !matchesFilter(p, filter)).map((p) => p.meta.id)), [problems, filter]);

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
  const resume = (sessionId: string) => navigate(`/session/${encodeURIComponent(sessionId)}`);
  const select = (problemId: string) => {
    setSelectedId(problemId);
    setCardOpen(true);
  };

  if (!problems) return error ? <p className="error">{error}</p> : <p>Loading…</p>;

  const actions = { now, starting, onStart: start, onResume: resume };
  const selected = cardOpen ? problems.find((p) => p.meta.id === selectedId) : undefined;
  const anchor = selected && cardAnchor(problems.map((p) => p.meta), selected.meta.id);

  return (
    <div className="home">
      <h1 className="visually-hidden">Floorplan</h1>
      <div className="home-top">
        <div className="die-wrap">
          <FloorplanDie problems={problems} nextUpId={picks?.newProblemId} selectedId={selectedId} dimmed={dimmed} onSelect={select} />
          {selected && anchor && (
            <div className="cell-card-anchor" style={anchor}>
              <CellCard key={selected.meta.id} problem={selected} {...actions} onClose={() => setCardOpen(false)} />
            </div>
          )}
        </div>
        <div className="home-side">
          {picks && <TodayPanel problems={problems} picks={picks} {...actions} />}
          <ProgressPanel problems={problems} progress={progress} />
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="filters">
        <label className="search">
          Search
          <input type="search" value={query} placeholder="Title or tag" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <Chips label="Standing" options={STANDINGS} value={standing} onChange={setStanding} />
        <Chips label="Difficulty" options={DIFFICULTIES} value={difficulty} onChange={setDifficulty} />
        <Choice label="Tag" options={allTags(problems)} value={tag} onChange={setTag} />
        <Choice label="Company" options={allCompanies(problems)} value={company} onChange={setCompany} />
        <label>
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as ProblemSort)}>
            <option value="never-attempted">Never attempted first</option>
            <option value="least-recent">Least recently practiced</option>
            <option value="block">By block</option>
          </select>
        </label>
      </div>
      <ProblemTable problems={shown} selectedId={selectedId} {...actions} onSelect={select} />
    </div>
  );
}
