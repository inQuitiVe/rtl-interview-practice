import type { Progress } from '../../shared/types.ts';
import { localDay } from './today.ts';

/** How far back the practice calendar goes: ten weeks. */
const CALENDAR_DAYS = 70;

/** The local day `back` days before `now`, stepped by calendar date so a 23- or 25-hour day is one day. */
function dayBefore(now: number, back: number): string {
  const d = new Date(now);
  return localDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime());
}

/**
 * The practice calendar and the streak, from the times at which sessions reached `done`. The streak is the run
 * of days with a finished session that ends today, or yesterday while today has none yet.
 */
export function progressOf(finishedAtMs: number[], now: number): Progress {
  const perDay = new Map<string, number>();
  for (const ms of finishedAtMs) {
    const day = localDay(ms);
    perDay.set(day, (perDay.get(day) ?? 0) + 1);
  }
  const has = (back: number) => perDay.has(dayBefore(now, back));

  const first = has(0) ? 0 : 1;
  let streakDays = 0;
  while (has(first + streakDays)) streakDays++;

  const progress: Progress = {
    today: localDay(now),
    streakDays,
    days: Array.from({ length: CALENDAR_DAYS }, (_, i) => {
      const day = dayBefore(now, CALENDAR_DAYS - 1 - i);
      return { day, finished: perDay.get(day) ?? 0 };
    }),
  };
  const lastFinishedDay = [...perDay.keys()].sort().at(-1); // 'YYYY-MM-DD' sorts by date
  if (lastFinishedDay) progress.lastFinishedDay = lastFinishedDay;
  return progress;
}
