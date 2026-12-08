import { useEffect, useRef, useState } from 'react';
import type { SessionView } from '../../../shared/types.ts';
import { formatElapsed, liveElapsedMs, liveTotalMs } from '../lib/timer.ts';

const PHASE_LABELS: Record<string, string> = { whiteboard: 'Whiteboard', rtl: 'RTL', review: 'Code review', done: 'Done' };
export const phaseLabel = (phase: string): string =>
  PHASE_LABELS[phase] ?? (phase.startsWith('followup-') ? `Follow-up ${Number(phase.slice('followup-'.length)) + 1}` : phase);

/**
 * Ticks every second. While an AI request from this page is pending the clock is frozen (the server
 * excludes that time too). When the view itself says the session is paused for the AI (a failed call
 * not yet retried, or a call still running from before a reload), it shows the server's frozen times.
 */
export function PhaseTimer({ view, waiting }: { view: SessionView; waiting: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const frozenAt = useRef<number | null>(null);
  const done = view.state.phase === 'done';

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [done]);

  if (waiting && frozenAt.current === null) frozenAt.current = Date.now();
  if (!waiting) frozenAt.current = null;
  const at = frozenAt.current ?? now;

  const paused = !done && view.times.pausedForAi;
  const phaseMs = done ? 0 : paused ? (view.times.byPhase[view.state.phase]?.activeMs ?? 0) : liveElapsedMs(view, at);
  const totalMs = done || paused ? view.times.totalActiveMs : liveTotalMs(view, at);
  const limitMs = view.problem.meta.suggestedMinutes * 60_000;

  return (
    <div className={`timer${totalMs > limitMs ? ' overtime' : ''}`} aria-live="off">
      {!done && (
        <span>
          {phaseLabel(view.state.phase)} <strong>{formatElapsed(phaseMs)}</strong>
        </span>
      )}
      <span>
        Total <strong>{formatElapsed(totalMs)}</strong> / {view.problem.meta.suggestedMinutes} min
      </span>
      {waiting ? <span className="waiting">Waiting for AI…</span> : paused && <span className="waiting">Clock paused until the AI answers</span>}
      {totalMs > limitMs && <span className="overtime-label">overtime</span>}
    </div>
  );
}
