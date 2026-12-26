import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { HOST, buildApp } from '../../server/app.ts';
import { loadSettings } from '../../server/config.ts';
import { ClaudeError } from '../../server/judge/claude.ts';
import { createGraderStore } from '../../server/judge/grader.ts';
import { loadProblem } from '../../server/problems/bank.ts';
import { BusyError, NotFoundError, PhaseError, ValidationError, createEngine, type Engine } from '../../server/sessions/engine.ts';

const problem = loadProblem('tests/fixtures/problems', 'mini');
const PNG = readFileSync('tests/fixtures/halves.png').toString('base64');
let engine: Engine;
let app: FastifyInstance;

const makeEngine = (selfGraded = false) =>
  createEngine({
    settings: { ...loadSettings(), sessionsDir: mkdtempSync(join(tmpdir(), 'api-sessions-')) },
    problems: [problem],
    judge: {
      whiteboard: async () => ({ missing: [], satisfied: ['A', 'B', 'P'], observations: 'SECRET-OBSERVATION' }),
      codeReview: async () => ({ score: 4, comments: 'c', met: [], unmet: [] }),
      discussion: async () => ({ score: 3, feedback: 'f', met: [], unmet: [] }),
    },
    selfGraded: () => selfGraded,
    simulate: async (o) => {
      writeFileSync(join(o.workDir, 'wave.vcd'), '$date');
      return { status: 'pass', tests: [{ name: 't', passed: true }], log: 'ok', vcdPath: join(o.workDir, 'wave.vcd') };
    },
    lint: async () => [],
    now: () => Date.now(),
  });

beforeEach(() => {
  engine = makeEngine();
  app = buildApp(engine);
});
afterEach(async () => {
  await app.close();
});

const post = (url: string, payload?: object) => app.inject({ method: 'POST', url, payload: payload ?? {} });

describe('HTTP API', () => {
  it('GET /api/today answers with the picks', async () => {
    const res = await app.inject('/api/today');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ newProblemId: 'mini' });
  });

  it('GET /api/progress answers with the streak and seventy days', async () => {
    const res = await app.inject('/api/progress');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ streakDays: 0 });
    expect(res.json().days).toHaveLength(70);
  });

  it('problem list leaks no rubric text', async () => {
    const res = await app.inject('/api/problems');
    expect(res.statusCode).toBe(200);
    for (const w of problem.rubric.whiteboard) {
      expect(res.body).not.toContain(w.point);
      w.hints.forEach((h) => expect(res.body).not.toContain(h));
    }
    problem.followups.forEach((f) => expect(res.body).not.toContain(f.prompt));
    expect(res.json()[0].meta.id).toBe('mini');
  });

  it.each([
    [new ValidationError('x'), 400],
    [new PhaseError('x'), 409],
    [new BusyError('x'), 409],
    [new NotFoundError('x'), 404],
    [new ClaudeError('timeout', 'x'), 502],
  ])('maps %o to %i', async (err, code) => {
    vi.spyOn(engine, 'appeal').mockRejectedValueOnce(err);
    const res = await post('/api/sessions/s1/appeal');
    expect(res.statusCode).toBe(code);
    expect(res.json().error).toBe('x');
  });

  it('POST /api/sessions/:id/give-up on a session still on the whiteboard is 409', async () => {
    const { state } = await engine.start('mini');
    expect((await post(`/api/sessions/${state.id}/give-up`, { phase: 'whiteboard' })).statusCode).toBe(409);
  });

  it('POST /api/sessions/:id/give-up for a phase the session is not in is 409', async () => {
    const { state } = await engine.start('mini');
    expect((await post(`/api/sessions/${state.id}/give-up`, { phase: 'rtl' })).statusCode).toBe(409);
  });

  it('POST /api/sessions/:id/give-up without a phase is 400', async () => {
    const { state } = await engine.start('mini');
    expect((await post(`/api/sessions/${state.id}/give-up`)).statusCode).toBe(400);
    expect((await post(`/api/sessions/${state.id}/give-up`, {})).statusCode).toBe(400);
  });

  it('POST /api/sessions/:id/heartbeat answers { away: false } for an open session', async () => {
    const { state } = await engine.start('mini');
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${state.id}/heartbeat` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ away: false });
  });

  it('a Claude failure reports its kind', async () => {
    vi.spyOn(engine, 'runReview').mockRejectedValueOnce(new ClaudeError('schema', 'bad answer'));
    const res = await post('/api/sessions/s1/review');
    expect(res.json()).toEqual({ error: 'bad answer', kind: 'schema' });
  });

  it('DELETE /api/problems/:id/sessions returns the count; an unknown problem is 404', async () => {
    await post('/api/sessions', { problemId: 'mini' });
    const res = await app.inject({ method: 'DELETE', url: '/api/problems/mini/sessions' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ deleted: 1 });
    expect((await app.inject({ method: 'DELETE', url: '/api/problems/nope/sessions' })).statusCode).toBe(404);
  });

  it('rejects path tricks in file names', async () => expect((await app.inject('/api/sessions/s1/files/..%2Fstate.json')).statusCode).toBe(400));

  it('binds to localhost', () => expect(HOST).toBe('127.0.0.1'));

  it('refuses a request whose Host is not loopback (DNS rebinding)', async () => {
    for (const host of ['evil.example', 'evil.example:5174', '127.0.0.1.evil.example']) {
      expect((await app.inject({ url: '/api/problems', headers: { host } })).statusCode).toBe(403);
    }
    for (const host of ['127.0.0.1:5174', '127.0.0.1:5173', 'localhost:5174', '[::1]:5174']) {
      expect((await app.inject({ url: '/api/problems', headers: { host } })).statusCode).toBe(200);
    }
  });

  it('refuses a cross-site request by its Origin and starts nothing', async () => {
    for (const origin of ['http://evil.example', 'null', 'http://127.0.0.1.evil.example']) {
      const res = await app.inject({ method: 'POST', url: '/api/sessions', headers: { origin }, payload: { problemId: 'mini' } });
      expect(res.statusCode).toBe(403);
    }
    expect(engine.listSessions()).toEqual([]);
    const ok = await app.inject({ method: 'POST', url: '/api/sessions', headers: { origin: 'http://127.0.0.1:5173' }, payload: { problemId: 'mini' } });
    expect(ok.statusCode).toBe(200);
  });

  it('rejects a text/plain body (a form-style cross-site POST)', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/sessions', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ problemId: 'mini' }) });
    expect(res.statusCode).toBe(415);
    expect(engine.listSessions()).toEqual([]);
  });

  it('rejects malformed bodies', async () => {
    expect((await post('/api/sessions', {})).statusCode).toBe(400);
    expect((await post('/api/sessions/s1/rtl', { code: 5 })).statusCode).toBe(400);
    expect((await post('/api/sessions/s1/followups/abc', { answer: 'x' })).statusCode).toBe(400);
  });

  it('runs a session over HTTP and serves only its attempt files', async () => {
    const started = await post('/api/sessions', { problemId: 'mini' });
    expect(started.statusCode).toBe(200);
    const id: string = started.json().state.id;
    expect((await app.inject(`/api/sessions/${id}/whiteboard/latest`)).statusCode).toBe(404);

    const wb = await post(`/api/sessions/${id}/whiteboard`, { pngBase64: PNG, scene: { elements: [] }, ports: 'p', tradeoffs: 't' });
    expect(wb.statusCode).toBe(200);
    expect(wb.json().state.phase).toBe('rtl');
    expect(wb.body).not.toContain('SECRET-OBSERVATION');
    expect((await app.inject(`/api/sessions/${id}/whiteboard/latest`)).json()).toMatchObject({ ports: 'p', tradeoffs: 't' });

    const rtl = await post(`/api/sessions/${id}/rtl`, { code: 'module dummy; endmodule' });
    expect(rtl.json()).toMatchObject({ view: { state: { phase: 'review' } }, sim: { status: 'pass', vcdPath: 'sim-attempt-1.vcd' } });
    const file = await app.inject(`/api/sessions/${id}/files/rtl-attempt-1.sv`);
    expect(file.statusCode).toBe(200);
    expect(file.body).toBe('module dummy; endmodule');
    expect((await app.inject(`/api/sessions/${id}/files/sim-attempt-1.vcd`)).statusCode).toBe(200);
    expect((await app.inject(`/api/sessions/${id}/files/state.json`)).statusCode).toBe(404);
    expect((await app.inject(`/api/sessions/${id}/files/ai-whiteboard-r1.json`)).statusCode).toBe(404);

    await post(`/api/sessions/${id}/review`);
    const fu = await post(`/api/sessions/${id}/followups/0`, { code: 'module dummy; endmodule' });
    expect(fu.json().sim.vcdPath).toBe('followup-01/sim-attempt-1.vcd');
    expect((await app.inject(`/api/sessions/${id}/files/followup-01/sim-attempt-1.vcd`)).statusCode).toBe(200);
    expect((await app.inject(`/api/sessions/${id}/files/followup-01/answer.md`)).statusCode).toBe(404);

    const list = await app.inject('/api/sessions');
    expect(list.json()[0]).toMatchObject({ id, problemId: 'mini' });
  });

  it('GET /api/sessions/:id/record returns the work so far and nothing hidden; an unknown session is 404', async () => {
    const id: string = (await post('/api/sessions', { problemId: 'mini' })).json().state.id;
    await post(`/api/sessions/${id}/whiteboard`, { pngBase64: PNG, scene: { elements: [] }, ports: 'p', tradeoffs: 't' });
    await post(`/api/sessions/${id}/rtl`, { code: 'module dummy; endmodule' });
    const rec = await app.inject(`/api/sessions/${id}/record`);
    expect(rec.statusCode).toBe(200);
    expect(rec.json()).toMatchObject({ whiteboard: [{ round: 1, ports: 'p', tradeoffs: 't' }], rtl: [{ attempt: 1, code: 'module dummy; endmodule' }] });
    expect(rec.body).not.toContain('SECRET-OBSERVATION');
    expect((await app.inject('/api/sessions/nope/record')).statusCode).toBe(404);
  });

  it('serves the built web app with a fallback to index.html', async () => {
    const dist = mkdtempSync(join(tmpdir(), 'dist-'));
    writeFileSync(join(dist, 'index.html'), '<html>APP</html>');
    const web = buildApp(engine, { staticDir: dist });
    expect((await web.inject('/')).body).toContain('APP');
    expect((await web.inject('/history')).body).toContain('APP');
    expect((await web.inject('/api/nope')).statusCode).toBe(404);
    await web.close();
  });
});

describe('self-check requests', () => {
  beforeEach(async () => {
    await app.close();
    engine = makeEngine(true);
    app = buildApp(engine);
  });

  it('runs a whiteboard self-check over HTTP', async () => {
    const id = (await post('/api/sessions', { problemId: 'mini' })).json().state.id;
    const wb = { pngBase64: PNG, scene: { elements: [] }, ports: 'P', tradeoffs: 'T' };
    const asked = await post(`/api/sessions/${id}/whiteboard`, wb);
    expect(asked.json().check.step).toBe('questions');
    problem.rubric.whiteboard.forEach((w) => expect(asked.body).not.toContain(w.point));
    expect((await app.inject(`/api/sessions/${id}/files/self-check-r1.json`)).statusCode).toBe(404);
    expect((await post(`/api/sessions/${id}/check/revise`, { round: 1 })).json().check).toBeUndefined();
    await post(`/api/sessions/${id}/whiteboard`, wb);
    expect((await post(`/api/sessions/${id}/check/points`, { round: 2 })).json().check.points).toHaveLength(3);
    const done = await post(`/api/sessions/${id}/check`, { phase: 'whiteboard', round: 2, met: ['A', 'B', 'P'] });
    expect(done.json().state.phase).toBe('rtl');
    expect((await post(`/api/sessions/${id}/check`, { phase: 'whiteboard', round: 2, met: [] })).statusCode).toBe(409);
  });

  it.each([['check/points', {}], ['check/revise', { round: '1' }], ['check', { phase: 'review' }], ['check', { phase: 'review', met: [1] }]])(
    'rejects a malformed %s body', async (path, body) => {
      const id = (await post('/api/sessions', { problemId: 'mini' })).json().state.id;
      expect((await post(`/api/sessions/${id}/${path}`, body)).statusCode).toBe(400);
    });
});

describe('grader API', () => {
  let gapp: FastifyInstance;
  let file: string;
  beforeEach(() => {
    file = join(mkdtempSync(join(tmpdir(), 'api-grader-')), 'grader.local.json');
    const store = createGraderStore({ ...loadSettings(), model: 'sonnet', codexCommand: 'tests/fixtures/fake-codex.mjs', graderFile: file });
    gapp = buildApp(engine, { grader: store });
  });
  afterEach(async () => {
    await gapp.close();
  });
  const put = (payload: object) => gapp.inject({ method: 'PUT', url: '/api/grader', payload });

  it('GET /api/grader returns current and models', async () => {
    const res = await gapp.inject('/api/grader');
    expect(res.statusCode).toBe(200);
    expect(res.json().current).toEqual({ provider: 'claude', model: 'sonnet' });
    expect(res.json().models).toEqual(expect.arrayContaining([
      { provider: 'claude', model: 'opus', label: 'Opus' },
      { provider: 'codex', model: 'gpt-test-luna', label: 'GPT-Test-Luna' },
    ]));
  });

  it('PUT /api/grader saves a listed model', async () => {
    const res = await put({ provider: 'codex', model: 'gpt-test-luna' });
    expect(res.statusCode).toBe(200);
    expect(res.json().current).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
    expect((await gapp.inject('/api/grader')).json().current).toEqual({ provider: 'codex', model: 'gpt-test-luna' });
  });

  it('PUT /api/grader accepts the self-check', async () => {
    expect((await put({ provider: 'self', model: 'self-check' })).statusCode).toBe(200);
    expect((await gapp.inject('/api/grader')).json().current).toEqual({ provider: 'self', model: 'self-check' });
  });

  it('PUT /api/grader rejects an unlisted model with 400', async () => {
    const res = await put({ provider: 'codex', model: 'gpt-nope' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toContain('gpt-nope');
    expect((await gapp.inject('/api/grader')).json().current).toEqual({ provider: 'claude', model: 'sonnet' });
  });

  it('PUT /api/grader validates the body', async () => {
    expect((await put({ provider: 'gemini', model: 'x' })).statusCode).toBe(400);
    expect((await put({ provider: 'claude' })).statusCode).toBe(400);
  });

  it('a request from another site cannot change the grader', async () => {
    const res = await gapp.inject({ method: 'PUT', url: '/api/grader', payload: { provider: 'claude', model: 'opus' }, headers: { origin: 'https://evil.example' } });
    expect(res.statusCode).toBe(403);
  });
});
