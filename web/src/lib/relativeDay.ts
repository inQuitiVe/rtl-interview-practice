const startOfLocalDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "today", "yesterday" or "n days ago", counted in local calendar days; a future date is "today". */
export function relativeDay(iso: string, now: number): string {
  const days = Math.round((startOfLocalDay(new Date(now)) - startOfLocalDay(new Date(iso))) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
