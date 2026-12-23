import { blockLabel } from '../../../shared/blocks.ts';
import type { ProblemSummary } from '../../../shared/types.ts';
import { relativeDay } from '../lib/relativeDay.ts';
import { formatElapsed } from '../lib/timer.ts';
import { Companies } from './Companies.tsx';
import { Pips } from './Pips.tsx';
import { ProblemActions } from './ProblemActions.tsx';
import { StandingMark } from './StandingMark.tsx';

interface Props {
  problems: ProblemSummary[]; now: number; selectedId: string | null; starting: string | null;
  onSelect: (problemId: string) => void; onStart: (problemId: string) => void; onResume: (sessionId: string) => void;
}

/** The bank as a table. A click on a row selects the problem's cell; only the row's buttons open a session. */
export function ProblemTable({ problems, now, selectedId, starting, onSelect, onStart, onResume }: Props) {
  if (problems.length === 0) return <p>No problems match these filters.</p>;
  return (
    <table className="list problem-table">
      <thead>
        <tr>
          <th aria-label="Standing" />
          <th>Problem</th>
          <th>Block</th>
          <th>Difficulty</th>
          <th>Best</th>
          <th>Last score</th>
          <th>Sessions</th>
          <th>Companies</th>
          <th aria-label="Actions" />
        </tr>
      </thead>
      <tbody>
        {problems.map((p) => {
          const { id, title, block, difficulty, companies } = p.meta;
          return (
            <tr
              key={id}
              aria-selected={selectedId === id}
              onClick={(e) => {
                if (!(e.target as Element).closest('button')) onSelect(id);
              }}
            >
              <td><StandingMark standing={p.standing} /></td>
              <td className="problem-title">{title}</td>
              <td className="label">{blockLabel(block)}</td>
              <td><span className={`diff ${difficulty}`}>{difficulty}</span></td>
              <td className="num">{p.bestTotalMs === undefined ? '—' : formatElapsed(p.bestTotalMs)}</td>
              <td><Pips value={p.lastAverageScore} /></td>
              <td className="num">
                <span title={p.lastPracticedAt ? `Last practiced ${relativeDay(p.lastPracticedAt, now)}` : undefined}>{p.attempts || '—'}</span>
              </td>
              <td className="companies"><Companies companies={companies} /></td>
              <td className="row-actions"><ProblemActions problem={p} starting={starting} onStart={onStart} onResume={onResume} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
