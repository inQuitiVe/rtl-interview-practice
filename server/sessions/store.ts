import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SessionState } from '../../shared/types.ts';

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Creates `sessionsDir/<id>` with id `YYYY-MM-DDTHHMMSS_<problemId>` (local time).
 * If that folder already exists (two starts in one second), tries `…-2_`, `…-3_`, and so on.
 */
export function createSessionDir(sessionsDir: string, problemId: string, now: Date): { id: string; dir: string } {
  if (!SAFE_NAME.test(problemId)) throw new Error(`Invalid problem id "${problemId}"`);
  mkdirSync(sessionsDir, { recursive: true });
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  for (let n = 1; ; n++) {
    const id = `${stamp}${n === 1 ? '' : `-${n}`}_${problemId}`;
    const dir = join(sessionsDir, id);
    try {
      mkdirSync(dir); // not recursive: fails if it exists, so the id is claimed atomically
      return { id, dir };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
}

export function loadState(dir: string): SessionState {
  const path = join(dir, 'state.json');
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as SessionState;
  } catch (err) {
    throw new Error(`Could not read session state ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Writes state.json.tmp, then renames it over state.json, so a crash never leaves a half-written file. */
export function saveState(dir: string, s: SessionState): void {
  const tmp = join(dir, 'state.json.tmp');
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n');
  renameSync(tmp, join(dir, 'state.json'));
}

/**
 * All readable sessions with their folder names, newest first. The folder name is usually the
 * session id, but a folder copied or restored by hand may differ. Unreadable or half-created folders
 * are skipped so one bad file can't break the history page.
 */
export function listStateDirs(sessionsDir: string): { name: string; state: SessionState }[] {
  if (!existsSync(sessionsDir)) return [];
  const found: { name: string; state: SessionState }[] = [];
  for (const name of readdirSync(sessionsDir)) {
    const dir = join(sessionsDir, name);
    if (!existsSync(join(dir, 'state.json'))) continue;
    try {
      found.push({ name, state: loadState(dir) });
    } catch {
      // skipped: see doc comment
    }
  }
  return found.sort((a, b) => b.state.createdAt.localeCompare(a.state.createdAt) || b.state.id.localeCompare(a.state.id));
}

/** All readable sessions, newest first (see listStateDirs). */
export function listStates(sessionsDir: string): SessionState[] {
  return listStateDirs(sessionsDir).map((f) => f.state);
}
