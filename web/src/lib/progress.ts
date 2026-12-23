import type { Progress } from '../../../shared/types.ts';

/** Calendar days from one 'YYYY-MM-DD' to a later one; UTC midnights, so no day is 23 or 25 hours long. */
const daysBetween = (from: string, to: string): number => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** Sent on `window` when finished sessions were deleted, so the top bar loads the streak again. */
export const PROGRESS_CHANGED = 'progress-changed';

/** The top bar's streak: how many days in a row, or how long ago the last finished session was. */
export function streakText(p: Progress): string {
  const streak = `${p.streakDays}-day streak`;
  if (p.streakDays > 0 || !p.lastFinishedDay) return streak;
  return `${streak} · last run ${daysBetween(p.lastFinishedDay, p.today)} days ago`;
}
