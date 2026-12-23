import type { Difficulty, Progress, ProblemSummary } from '../../../shared/types.ts';
import { progressCounts } from '../lib/standing.ts';

const DIFFICULTIES: [Difficulty, string][] = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];

/** How much of the bank is placed, and on which of the last seventy days a session was finished. */
export function ProgressPanel({ problems, progress }: { problems: ProblemSummary[]; progress?: Progress | null }) {
  const { total, placed, gold, hot, byDifficulty } = progressCounts(problems);
  const width = (n: number) => ({ width: `${total === 0 ? 0 : (n / total) * 100}%` });
  return (
    <section className="card panel" aria-label="Progress">
      <h2>Progress</h2>
      <div className="meter" role="img" aria-label={`${placed} of ${total} placed, ${gold} gold, ${hot} hot`}>
        <span className="gold" style={width(gold)} />
        <span className="placed" style={width(placed - gold)} />
        <span className="hot" style={width(hot)} />
      </div>
      <p className="num progress-line">{`${placed} / ${total} placed · ${gold} gold · ${hot} hot`}</p>
      <ul className="by-difficulty">
        {DIFFICULTIES.map(([d, name]) => (
          <li key={d}><span className={`diff ${d}`}>{name}</span>{` ${byDifficulty[d].placed} / ${byDifficulty[d].total}`}</li>
        ))}
      </ul>
      {progress && progress.days.length > 0 && (
        <>
          <span className="label">Last ten weeks</span>
          <div className="calendar">
            {progress.days.map(({ day, finished }) => (
              <i
                key={day}
                className={`n${Math.min(finished, 3)}${day === progress.today ? ' today' : ''}`}
                title={`${day}: ${finished} ${finished === 1 ? 'session' : 'sessions'}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
