import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { NoteVersionResult } from '../../shared/types.ts';
import { buildApp } from '../../server/app.ts';
import { loadSettings } from '../../server/config.ts';
import { createLock } from '../../server/notes/lock.ts';
import { createNotesStore, type NotesStore } from '../../server/notes/store.ts';
import { RepoStateError, type Versioner } from '../../server/notes/versions.ts';
import { loadProblem } from '../../server/problems/bank.ts';
import { createEngine } from '../../server/sessions/engine.ts';

const RESULT: NoteVersionResult = { committed: true, commit: 'abc', branch: 'main', pushed: true };
const LINT = { errors: [], warnings: ['%Warning-UNUSED x'] };

let dir: string;
let store: NotesStore;
let saves: [string, string][];
let events: string[];
let saveDelayMs: number;
let app: FastifyInstance;

const engine = () =>
  createEngine({
    settings: { ...loadSettings(), sessionsDir: mkdtempSync(join(tmpdir(), 'notes-api-sessions-')) },
    problems: [loadProblem('tests/fixtures/problems', 'mini')],
    judge: {
      whiteboard: async () => ({ missing: [], satisfied: [], observations: '' }),
      codeReview: async () => ({ score: 4, comments: '', met: [], unmet: [] }),
      discussion: async () => ({ score: 3, feedback: '', met: [], unmet: [] }),
    },
    selfGraded: () => false,
    simulate: async () => ({ status: 'pass', tests: [], log: '' }),
    lint: async () => [],
    now: () => Date.now(),
  });

beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), 'notes-api-')), 'notes');
  const real = createNotesStore({ dir, now: () => Date.now(), isIgnored: () => false });
  events = [];
  store = { ...real, update: (slug, patch) => (events.push('update'), real.update(slug, patch)) };
  saves = [];
  saveDelayMs = 0;
  const versioner: Versioner = {
    save: async (slug, png) => {
      saves.push([slug, png]);
      events.push('save-start');
      await new Promise((r) => setTimeout(r, saveDelayMs));
      events.push('save-end');
      return RESULT;
    },
  };
  app = buildApp(engine(), { notes: { store, versioner, lint: async () => LINT } });
});
afterEach(async () => {
  await app.close();
});

const req = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as object | undefined, headers: { host: '127.0.0.1:5174' } });

describe('notes API', () => {
  it('creates, reads, lists and saves a note', async () => {
    const created = await req('POST', '/api/notes', { title: 'T', category: 'C' });
    expect(created.statusCode).toBe(200);
    expect(created.json()).toEqual({ slug: 't' });
    const saved = await req('PUT', '/api/notes/t', { code: 'x', tags: ['a'] });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ updated: expect.any(String) });
    const got = await req('GET', '/api/notes/t');
    expect(got.json()).toMatchObject({ code: 'x', meta: { title: 'T', category: 'C', tags: ['a'] } });
    const list = await req('GET', '/api/notes');
    expect(list.json()).toEqual([expect.objectContaining({ slug: 't', title: 'T' })]);
  });

  it('rejects bad bodies', async () => {
    expect((await req('POST', '/api/notes', { title: 'T' })).statusCode).toBe(400);
    await req('POST', '/api/notes', { title: 'T', category: 'C' });
    expect((await req('PUT', '/api/notes/t', { tags: 'a' })).statusCode).toBe(400);
    expect((await req('PUT', '/api/notes/t', { code: 3 })).statusCode).toBe(400);
    expect((await req('POST', '/api/notes/t/lint', {})).statusCode).toBe(400);
    expect((await req('POST', '/api/notes/t/versions', {})).statusCode).toBe(400);
  });

  it('rejects bad slugs on every route', async () => {
    const routes: ['GET' | 'POST' | 'PUT', string, unknown][] = [
      ['GET', '', undefined],
      ['PUT', '', { code: 'x' }],
      ['POST', '/lint', { code: 'x' }],
      ['POST', '/versions', { pngBase64: 'x' }],
    ];
    for (const [method, tail, body] of routes) {
      expect((await req(method, `/api/notes/A${tail}`, body)).statusCode).toBe(400);
      expect([400, 404]).toContain((await req(method, `/api/notes/..%2Fx${tail}`, body)).statusCode);
      expect([400, 404]).toContain((await req(method, `/api/notes/a%2Fb${tail}`, body)).statusCode);
    }
    expect(readdirSync(dirname(dir))).toEqual([]);
    expect(existsSync(join(dirname(dir), 'x'))).toBe(false);
    expect(saves).toEqual([]);
  });

  it('answers 404 for an unknown note', async () => {
    expect((await req('GET', '/api/notes/nope')).statusCode).toBe(404);
    expect((await req('PUT', '/api/notes/nope', { code: 'x' })).statusCode).toBe(404);
    expect((await req('POST', '/api/notes/nope/lint', { code: 'x' })).statusCode).toBe(404);
    expect((await req('POST', '/api/notes/nope/versions', { pngBase64: 'x' })).statusCode).toBe(404);
  });

  it('passes lint and versions through', async () => {
    await req('POST', '/api/notes', { title: 'T', category: 'C' });
    expect((await req('POST', '/api/notes/t/lint', { code: 'module m; endmodule' })).json()).toEqual(LINT);
    expect((await req('POST', '/api/notes/t/versions', { pngBase64: 'PNG' })).json()).toEqual(RESULT);
    expect(saves).toEqual([['t', 'PNG']]);
  });

  it('answers 409 with the reason when the repo is not ready for a version', async () => {
    await req('POST', '/api/notes', { title: 'T', category: 'C' });
    const refusing: Versioner = { save: async () => { throw new RepoStateError('a merge is in progress'); } };
    const other = buildApp(engine(), { notes: { store, versioner: refusing, lint: async () => LINT } });
    const r = await other.inject({ method: 'POST', url: '/api/notes/t/versions', payload: { pngBase64: 'PNG' }, headers: { host: '127.0.0.1:5174' } });
    await other.close();
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: 'a merge is in progress' });
  });

  it('makes an autosave wait for a version that is being saved', async () => {
    await req('POST', '/api/notes', { title: 'T', category: 'C' });
    events = [];
    saveDelayMs = 50;
    const version = req('POST', '/api/notes/t/versions', { pngBase64: 'PNG' });
    const save = req('PUT', '/api/notes/t', { code: 'later' });
    expect((await version).statusCode).toBe(200);
    expect((await save).statusCode).toBe(200);
    expect(events).toEqual(['save-start', 'save-end', 'update']);
  });

  it('has no notes routes when notes are not configured', async () => {
    const plain = buildApp(engine());
    const r = await plain.inject({ method: 'GET', url: '/api/notes', headers: { host: '127.0.0.1:5174' } });
    expect(r.statusCode).toBe(404);
    await plain.close();
  });
});

describe('createLock', () => {
  it('runs calls one at a time in arrival order, even after a failure', async () => {
    const lock = createLock();
    const order: string[] = [];
    const slow = lock(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push('slow');
    });
    const failing = lock(() => {
      order.push('failing');
      throw new Error('boom');
    });
    const fast = lock(() => order.push('fast'));
    await slow;
    await expect(failing).rejects.toThrow('boom');
    await fast;
    expect(order).toEqual(['slow', 'failing', 'fast']);
  });
});
