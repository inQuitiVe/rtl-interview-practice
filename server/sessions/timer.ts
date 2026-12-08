import type { PhaseKey, PhaseTime, TimerEvent } from '../../shared/types.ts';

/**
 * Splits wall time into per-phase active time and AI wait (spec §5: the clock pauses while waiting
 * for the AI). Time before the first phase_start, and after the session reaches `done`, is not counted.
 * An AI call that has not ended yet counts as wait up to `now`.
 */
export function computeTimes(events: TimerEvent[], now: number): { byPhase: Partial<Record<PhaseKey, PhaseTime>>; totalActiveMs: number } {
  const byPhase: Partial<Record<PhaseKey, PhaseTime>> = {};
  let phase: PhaseKey | undefined;
  let cursor = 0;
  let aiOpen = false;

  const advanceTo = (until: number) => {
    if (phase !== undefined && phase !== 'done' && until > cursor) {
      const t = (byPhase[phase] ??= { activeMs: 0, aiWaitMs: 0 });
      if (aiOpen) t.aiWaitMs += until - cursor;
      else t.activeMs += until - cursor;
    }
    cursor = Math.max(cursor, until);
  };

  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    advanceTo(e.at);
    if (e.type === 'phase_start') {
      phase = e.phase;
      if (phase !== 'done') byPhase[phase] ??= { activeMs: 0, aiWaitMs: 0 };
    } else {
      aiOpen = e.type === 'ai_start';
    }
  }
  advanceTo(now);

  const totalActiveMs = Object.values(byPhase).reduce((sum, t) => sum + (t?.activeMs ?? 0), 0);
  return { byPhase, totalActiveMs };
}
