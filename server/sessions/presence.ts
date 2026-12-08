import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** A sign of life more than this long after the previous one records the gap as away (exactly this long is not). */
export const AWAY_AFTER_MS = 120_000;

export interface AwayInterval { from: number; to: number }
export interface Presence {
  /** Time of the last sign of life; absent until the first one (sessions from before this feature). */
  lastSeenAt?: number;
  away: AwayInterval[];
}

/**
 * Lives in its own file, not in state.json: an engine action that calls the AI holds the session lock for
 * minutes and saves its own copy of state.json at the end, which would overwrite anything a heartbeat wrote there.
 */
const fileOf = (dir: string) => join(dir, 'presence.json');

/** `{ away: [] }` when the file is missing or unreadable: the session is not tracked yet. */
export function loadPresence(dir: string): Presence {
  try {
    const p = JSON.parse(readFileSync(fileOf(dir), 'utf8')) as Partial<Presence>;
    return { ...(typeof p.lastSeenAt === 'number' ? { lastSeenAt: p.lastSeenAt } : {}), away: Array.isArray(p.away) ? p.away : [] };
  } catch {
    return { away: [] };
  }
}

/**
 * Records a sign of life at `now`; `away` says whether it closed an away interval. A synchronous
 * read-modify-write with no await, so it never interleaves with another request, and it touches only presence.json.
 */
export function markSeen(dir: string, now: number): { away: boolean } {
  const p = loadPresence(dir);
  const away = p.lastSeenAt !== undefined && now - p.lastSeenAt > AWAY_AFTER_MS;
  if (away) p.away.push({ from: p.lastSeenAt!, to: now });
  p.lastSeenAt = now;
  const tmp = join(dir, 'presence.json.tmp');
  writeFileSync(tmp, JSON.stringify(p) + '\n');
  renameSync(tmp, fileOf(dir));
  return { away };
}

/** Where the clock stops when times are computed at `now`: at the last sign of life once it is stale. */
export function clockEnd(p: Presence, now: number): number {
  return p.lastSeenAt !== undefined && now - p.lastSeenAt > AWAY_AFTER_MS ? p.lastSeenAt : now;
}
