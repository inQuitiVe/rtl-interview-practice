import type { SessionView } from '../../../shared/types.ts';

/** Active time in the current phase: wall time since it started, minus time spent waiting for the AI. */
export const liveElapsedMs = (v: SessionView, now: number): number =>
  Math.max(0, now - v.times.currentPhaseStartedAt - v.times.aiWaitMsInCurrentPhase);

/** Finished phases plus the live current phase. */
export const liveTotalMs = (v: SessionView, now: number): number =>
  v.times.totalActiveMs - (v.times.byPhase[v.state.phase]?.activeMs ?? 0) + liveElapsedMs(v, now);

const pad = (n: number) => String(n).padStart(2, '0');

/** mm:ss, or h:mm:ss from one hour up. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
