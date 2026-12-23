import { useEffect, useRef, useState } from 'react';
import type { SessionView } from '../../../shared/types.ts';
import { liveElapsedMs, liveTotalMs } from './timer.ts';

/**
 * The session's clock, ticking every second. While an AI request from this page is pending it is frozen (the
 * server excludes that time too). When the view itself says the session is paused for the AI (a failed call
 * not yet retried, or a call still running from before a reload), it gives the server's frozen times.
 */
export function useSessionClock(view: SessionView, waiting: boolean): { phaseMs: number; totalMs: number; paused: boolean } {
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
  return {
    phaseMs: done ? 0 : paused ? (view.times.byPhase[view.state.phase]?.activeMs ?? 0) : liveElapsedMs(view, at),
    totalMs: done || paused ? view.times.totalActiveMs : liveTotalMs(view, at),
    paused,
  };
}
