import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionState } from '../../shared/types.ts';
import { createSessionDir, listStates, loadState, saveState } from '../../server/sessions/store.ts';

const fakeState = (id: string, createdAt = '2026-12-07T15:30:12.000Z'): SessionState => ({
  id, problemId: 'sync-fifo', createdAt, phase: 'whiteboard', events: [],
  whiteboard: { round: 0, passed: false, completedWithHints: false, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] },
  rtl: { attempts: 0, passed: false, lintWarnings: [] },
  followups: [],
});

let root: string;
let d: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sessions-'));
  d = mkdtempSync(join(tmpdir(), 'one-session-'));
});

describe('session store', () => {
  it('creates collision-free ids and saves atomically', () => {
    const a = createSessionDir(root, 'sync-fifo', new Date('2026-12-07T15:30:12'));
    expect(a.id).toBe('2026-12-07T153012_sync-fifo');
    saveState(a.dir, fakeState(a.id));
    expect(existsSync(join(a.dir, 'state.json.tmp'))).toBe(false);
    expect(loadState(a.dir).id).toBe(a.id);
    const b = createSessionDir(root, 'sync-fifo', new Date('2026-12-07T15:30:12'));
    expect(b.id).not.toBe(a.id);
    expect(b.id).toMatch(/^2026-12-07T153012-\d+_sync-fifo$/);
    expect(existsSync(b.dir)).toBe(true);
  });

  it('refuses problem ids that are not plain names', () => {
    expect(() => createSessionDir(root, '../evil', new Date())).toThrow();
  });

  it('corrupt state names the file', () => {
    writeFileSync(join(d, 'state.json'), '{');
    expect(() => loadState(d)).toThrow(/state\.json/);
  });

  it('lists sessions newest first and skips unreadable ones', () => {
    for (const [id, at] of [['old', '2026-12-01T10:00:00.000Z'], ['new', '2026-12-07T10:00:00.000Z']] as const) {
      mkdirSync(join(root, id));
      saveState(join(root, id), fakeState(id, at));
    }
    mkdirSync(join(root, 'broken'));
    writeFileSync(join(root, 'broken', 'state.json'), 'not json');
    expect(listStates(root).map((s) => s.id)).toEqual(['new', 'old']);
    expect(listStates(join(root, 'missing'))).toEqual([]);
  });
});
