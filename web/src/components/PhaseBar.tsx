import { Link } from 'react-router-dom';
import type { SessionView } from '../../../shared/types.ts';
import { phaseSegments, type PhaseSegment } from '../lib/phases.ts';
import { formatElapsed } from '../lib/timer.ts';
import { GraderSelect } from './GraderSelect.tsx';
import { PhaseTimer } from './PhaseTimer.tsx';

const STATES = { done: 'done', current: 'current', todo: 'not started', skipped: 'skipped' } as const;
const nameOf = (s: PhaseSegment): string =>
  `${s.name}: ${STATES[s.state]}${s.activeMs === undefined ? '' : `, ${formatElapsed(s.activeMs)}`}`;

/** The top of the session page: leave, the phases of this session, the clock and the grader. */
export function PhaseBar({ view, waiting, onGraderChange }: { view: SessionView; waiting: boolean; onGraderChange?: () => void }) {
  return (
    <header className="phase-bar">
      <Link to="/" className="button secondary leave" aria-label="Leave session" title="Leave session">✕</Link>
      <ol aria-label="Phases">
        {phaseSegments(view).map((s) => (
          <li key={s.key} className={`segment ${s.colour} ${s.state}`} aria-label={nameOf(s)} title={nameOf(s)} aria-current={s.state === 'current' ? 'step' : undefined}>
            <span>{s.short}</span>
            {s.activeMs !== undefined && <span>{formatElapsed(s.activeMs)}</span>}
          </li>
        ))}
      </ol>
      <PhaseTimer view={view} waiting={waiting} />
      <GraderSelect onGraderChange={onGraderChange} />
    </header>
  );
}
