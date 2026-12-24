import { Link } from 'react-router-dom';
import { blockLabel } from '../../../shared/blocks.ts';
import { averageOf } from '../../../shared/scores.ts';
import type { ProblemSummary, SessionSummary, SessionView } from '../../../shared/types.ts';
import { groupSessionsByProblem } from '../lib/history.ts';
import { phaseSegments, type PhaseSegment } from '../lib/phases.ts';
import { countsForBest, earlierLine, goldMissLines, placedLine, scoredPhases, scoreOf, stampText, versusLine, wasSelfChecked } from '../lib/result.ts';
import { localDate, progressCounts } from '../lib/standing.ts';
import { formatElapsed } from '../lib/timer.ts';
import { Mascot } from './Mascot.tsx';
import { Pips } from './Pips.tsx';

interface Props {
  view: SessionView;
  /** All sessions and all problems; null when a list could not be loaded. */
  sessions: SessionSummary[] | null;
  problems: ProblemSummary[] | null;
  starting: boolean;
  onAgain: () => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What stands beside the time of a phase: how it went, in counts, who checked it, and how long the grading took. */
function phaseNote(view: SessionView, s: PhaseSegment): string {
  if (s.state === 'skipped') return 'skipped';
  const { whiteboard: wb, rtl, followups } = view.state;
  const wait = view.times.byPhase[s.key]?.aiWaitMs ?? 0;
  const facts: (string | false | undefined)[] = [];
  if (s.key === 'whiteboard') facts.push(plural(wb.round, 'round'), wb.appealed && 'appealed', wb.completedWithHints && 'points missed');
  else if (s.key === 'rtl') facts.push(rtl.gaveUp && 'gave up', plural(rtl.attempts, 'testbench run'));
  else if (s.key !== 'review') {
    const f = followups[Number(s.key.slice('followup-'.length))];
    facts.push(f.gaveUp && 'gave up', f.type === 'code' ? plural(f.attempts, 'testbench run') : 'discussion');
  }
  facts.push(wasSelfChecked(view.state, s.key) && 'self-checked', wait >= 1000 && `grading ${formatElapsed(wait)}`);
  return facts.filter(Boolean).join(' · ');
}

function Tile({ name, value, note, over = false }: { name: string; value: string; note: string; over?: boolean }) {
  return (
    <div className={`tile${over ? ' over' : ''}`} role="group" aria-label={name}>
      <span className="label">{name}</span>
      <strong>{value}</strong>
      <span className="num">{note}</span>
    </div>
  );
}

/** The top of a finished session's page: what it did to the die, its numbers, and how it compares. */
export function ResultHero({ view, sessions, problems, starting, onAgain }: Props) {
  const { meta } = view.problem;
  const { rtl } = view.state;
  const { totalActiveMs } = view.times;
  const standing = view.result?.standing ?? 'unplaced';
  const counts = problems && progressCounts(problems);
  const average = averageOf(view.scores);
  const segments = phaseSegments(view);
  const timed = segments.filter((s) => s.activeMs !== undefined);
  const misses = goldMissLines(view);

  const mine = groupSessionsByProblem(sessions ?? []).find((g) => g.problemId === view.state.problemId);
  const runs = mine?.sessions.filter((s) => s.phase === 'done') ?? [];
  // A cell shows its latest finished run. When this is an older one, what it says about the cell is history.
  const now = problems?.find((p) => p.meta.id === view.state.problemId)?.standing;
  const earlier = runs.length > 0 && runs.at(-1)!.id !== view.state.id;
  const missesTitle = earlier ? 'What kept this run from gold' : 'What keeps this cell from gold';
  const longest = Math.max(1, ...runs.map((s) => s.totalActiveMs));
  const compared = versusLine(runs, view.state.id);

  return (
    <div className="result">
      <section className="card result-main" aria-label="Result">
        <span className={`stamp ${standing}`}>{stampText(standing)}</span>
        <p className="result-meta">
          <span className="label">{blockLabel(meta.block)}</span>
          <span className={`diff ${meta.difficulty}`}>{meta.difficulty}</span>
          <span className="num">{localDate(view.state.createdAt)}</span>
        </p>
        <h1>{meta.title}</h1>
        {counts && <p className="muted">{earlier && now ? earlierLine(now, counts.placed, counts.total) : placedLine(standing, counts.placed, counts.total)}</p>}

        <div className="tiles">
          <Tile name="Time" value={formatElapsed(totalActiveMs)} note={`of ${meta.suggestedMinutes} min`} over={totalActiveMs > meta.suggestedMinutes * 60_000} />
          <Tile name="Average score" value={average === undefined ? '—' : `${average.toFixed(1)} / 5`} note={scoredPhases(view).map((s) => `${s.short}: ${s.score}`).join(' · ')} />
          <Tile
            name="Testbench runs"
            value={String(rtl.attempts)}
            note={!rtl.passed ? 'not passed' : rtl.lintWarnings.length === 0 ? 'lint clean' : plural(rtl.lintWarnings.length, 'lint warning')}
          />
        </div>

        <span className="label">Where the time went</span>
        <div className="lane" role="img" aria-label={timed.map((s) => `${s.name} ${formatElapsed(s.activeMs!)}`).join(', ')}>
          {timed.map((s) => <span key={s.key} className={s.colour} style={{ flexGrow: s.activeMs! / 1000 }}><span>{s.short}</span></span>)}
        </div>
        <ul className="time-rows">
          {segments.map((s) => (
            <li key={s.key} className={s.colour}>
              <span>{s.name}</span>
              <span className="muted">{phaseNote(view, s)}</span>
              <span className="num">{s.activeMs === undefined ? '—' : formatElapsed(s.activeMs)}</span>
              <Pips value={scoreOf(view, s.key)} />
            </li>
          ))}
        </ul>

        <div className="actions">
          <Link to="/" className="button">Back to the floorplan</Link>
          <button type="button" className="secondary" disabled={starting} onClick={onAgain}>{starting ? 'Starting…' : 'Practice again'}</button>
        </div>
      </section>

      <div className="result-side">
        {runs.length > 0 && (
          <section className="card panel" aria-label="You vs. you">
            <h2>You vs. you</h2>
            <ol className="versus">
              {runs.map((s) => {
                const best = countsForBest(s) && s.totalActiveMs === mine!.bestTotalMs;
                const marks = [s.id === view.state.id && 'this run', best && 'best'].filter(Boolean).join(' · ');
                return (
                  <li key={s.id} className={best ? 'best' : undefined}>
                    <span className="num">{localDate(s.createdAt)}</span>
                    <span className="track"><span className="bar" style={{ width: `${(s.totalActiveMs / longest) * 100}%` }} /></span>
                    <span className="num">{formatElapsed(s.totalActiveMs)}</span>
                    {marks && <span className="versus-marks">{marks}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {misses.length > 0 && (
          <section className="card panel" aria-label={missesTitle}>
            <h2>{missesTitle}</h2>
            <ul>{misses.map((m) => <li key={m}>{m}</li>)}</ul>
          </section>
        )}
        {compared && (
          <div className="result-mascot">
            <Mascot pose={standing === 'hot' ? 'standing' : 'pleased'} />
            <div className="say" role="status"><p>{compared}</p></div>
          </div>
        )}
      </div>
    </div>
  );
}
