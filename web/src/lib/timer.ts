import type { SessionView } from '../../../shared/types.ts';

/** Time since the server computed the view; never negative when this browser's clock is behind the server's. */
const sinceComputedMs = (v: SessionView, now: number): number => Math.max(0, now - v.times.computedAt);

/** Active time in the current phase: what the server counted (no AI wait, no time away) plus the time since. */
export const liveElapsedMs = (v: SessionView, now: number): number =>
  (v.times.byPhase[v.state.phase]?.activeMs ?? 0) + sinceComputedMs(v, now);

/** Active time over the whole session, run on from the server's total. */
export const liveTotalMs = (v: SessionView, now: number): number => v.times.totalActiveMs + sinceComputedMs(v, now);

const pad = (n: number) => String(n).padStart(2, '0');

/** mm:ss, or h:mm:ss from one hour up. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
