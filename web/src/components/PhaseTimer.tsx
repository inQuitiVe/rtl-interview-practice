import type { SessionView } from '../../../shared/types.ts';
import { formatElapsed } from '../lib/timer.ts';
import { useSessionClock } from '../lib/useSessionClock.ts';

const PHASE_LABELS: Record<string, string> = { whiteboard: 'Whiteboard', rtl: 'RTL', review: 'Code review', done: 'Done' };
export const phaseLabel = (phase: string): string =>
  PHASE_LABELS[phase] ?? (phase.startsWith('followup-') ? `Follow-up ${Number(phase.slice('followup-'.length)) + 1}` : phase);

// Without an open check the clock stands still after a failed AI call; with No AI chosen since, no AI will answer.
const pausedText = (view: SessionView): string =>
  view.check ? 'Clock paused while you check' : view.selfGraded ? 'Clock paused until you submit again' : 'Clock paused until the AI answers';

/** The clock in words: the time in this phase, the total against the suggested time, and why it stands still. */
export function PhaseTimer({ view, waiting }: { view: SessionView; waiting: boolean }) {
  const { phaseMs, totalMs, paused } = useSessionClock(view, waiting);
  const done = view.state.phase === 'done';
  const limitMs = view.problem.meta.suggestedMinutes * 60_000;

  return (
    <div className={`timer${totalMs > limitMs ? ' overtime' : ''}`} aria-live="off">
      {!done && (
        <span>
          {phaseLabel(view.state.phase)} <strong>{formatElapsed(phaseMs)}</strong>
        </span>
      )}
      <span className="total">
        Total <strong>{formatElapsed(totalMs)}</strong> / {view.problem.meta.suggestedMinutes} min
      </span>
      {waiting ? (
        <span className="waiting">Waiting for AI…</span>
      ) : (
        paused && <span className="waiting">{pausedText(view)}</span>
      )}
      {totalMs > limitMs && <span className="overtime-label">overtime</span>}
    </div>
  );
}
