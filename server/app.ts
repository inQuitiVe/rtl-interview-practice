import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply } from 'fastify';
import type { GraderChoice, NoteLint, NoteUpdate } from '../shared/types.ts';
import { ClaudeError } from './judge/claude.ts';
import { GraderChoiceError, type GraderStore } from './judge/grader.ts';
import { createLock } from './notes/lock.ts';
import { SLUG, type NotesStore } from './notes/store.ts';
import { RepoStateError, type Versioner } from './notes/versions.ts';
import { BusyError, NotFoundError, PhaseError, ValidationError, type Engine } from './sessions/engine.ts';

/** The server only ever listens on loopback: it runs local tools (verilator, claude) for one person. */
export const HOST = '127.0.0.1';

const BODY_LIMIT = 15 * 1024 * 1024;
const FILE_NAME = /^[\w.-]+$/;
const FOLLOWUP_DIR = /^followup-\d{2}$/;
/** Files the client may download. AI outputs and state.json stay server-side (they hold what is hidden until the summary). */
const SERVABLE = /^(rtl-attempt-\d+\.sv|sim-attempt-\d+\.(log|vcd)|whiteboard-r\d+\.(png|excalidraw))$/;
const CONTENT_TYPES: Record<string, string> = {
  '.sv': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.vcd': 'application/octet-stream',
  '.png': 'image/png',
  '.excalidraw': 'application/json',
};

const str = { type: 'string' } as const;
const body = (properties: Record<string, object>, required: string[]) => ({ body: { type: 'object', properties, required } });
type IdParams = { Params: { id: string } };

/**
 * Binding to loopback does not stop a web page from reaching the server: a page can POST to
 * 127.0.0.1 cross-site, or rebind its own domain name to 127.0.0.1. So every request must name a
 * loopback Host, and an Origin (when sent) must be loopback too. Any port is allowed: the Vite dev
 * proxy forwards the browser's Host (127.0.0.1:5173) unchanged.
 */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const hostnameOf = (host: string): string =>
  (host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]).toLowerCase();
function isLoopbackOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && LOOPBACK.has(u.hostname);
  } catch {
    return false;
  }
}

function statusOf(err: unknown): number {
  if (err instanceof ValidationError || err instanceof GraderChoiceError) return 400;
  if (err instanceof NotFoundError) return 404;
  if (err instanceof PhaseError || err instanceof BusyError || err instanceof RepoStateError) return 409;
  if (err instanceof ClaudeError) return 502;
  const code = (err as FastifyError).statusCode;
  return typeof code === 'number' && code >= 400 && code < 500 ? code : 500;
}

/** Free notes: the folder store, git versions, and a lint of a code string. */
export interface NotesDeps { store: NotesStore; versioner: Versioner; lint: (code: string) => Promise<NoteLint> }

export function buildApp(engine: Engine, opts: { staticDir?: string; grader?: GraderStore; notes?: NotesDeps } = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: BODY_LIMIT, ajv: { customOptions: { coerceTypes: false } } });
  // Only JSON bodies: a cross-site form can send text/plain without a CORS preflight.
  app.removeContentTypeParser('text/plain');

  app.addHook('onRequest', async (req, reply) => {
    const { host, origin } = req.headers;
    if (!host || !LOOPBACK.has(hostnameOf(host)) || (origin !== undefined && !isLoopbackOrigin(origin))) {
      return reply.code(403).send({ error: 'Only requests from this machine are allowed' });
    }
  });

  app.setErrorHandler((err, _req, reply) => {
    const status = statusOf(err);
    const message = err instanceof Error ? err.message : String(err);
    if (status === 500) console.error(err);
    void reply.code(status).send(err instanceof ClaudeError ? { error: message, kind: err.kind } : { error: message });
  });

  app.get('/api/problems', async () => engine.listProblems());
  app.get('/api/today', async () => engine.today());
  app.get('/api/progress', async () => engine.progress());
  app.delete<IdParams>('/api/problems/:id/sessions', async (req) => engine.deleteProblemSessions(req.params.id));
  app.get('/api/sessions', async () => engine.listSessions());
  app.post<{ Body: { problemId: string } }>('/api/sessions', { schema: body({ problemId: str }, ['problemId']) }, async (req) => engine.start(req.body.problemId));
  app.get<IdParams>('/api/sessions/:id', async (req) => engine.view(req.params.id));

  app.get<IdParams>('/api/sessions/:id/whiteboard/latest', async (req, reply) => {
    const latest = engine.latestWhiteboard(req.params.id);
    return latest ?? reply.code(404).send({ error: 'No whiteboard has been submitted yet' });
  });
  app.post<IdParams & { Body: { pngBase64: string; scene: unknown; ports: string; tradeoffs: string } }>(
    '/api/sessions/:id/whiteboard',
    { schema: body({ pngBase64: str, scene: {}, ports: str, tradeoffs: str }, ['pngBase64', 'ports', 'tradeoffs']) },
    async (req) => engine.submitWhiteboard(req.params.id, req.body),
  );
  app.get<IdParams>('/api/sessions/:id/record', async (req) => engine.record(req.params.id));
  app.post<IdParams>('/api/sessions/:id/heartbeat', async (req) => engine.heartbeat(req.params.id));
  app.post<IdParams>('/api/sessions/:id/appeal', async (req) => engine.appeal(req.params.id));
  // The self-check of an open submission: ask for the points, go back to the work, or finish with what was met.
  const roundBody = body({ round: { type: 'integer' } }, ['round']);
  app.post<IdParams & { Body: { round: number } }>('/api/sessions/:id/check/points', { schema: roundBody }, async (req) =>
    engine.showPoints(req.params.id, req.body.round),
  );
  app.post<IdParams & { Body: { round: number } }>('/api/sessions/:id/check/revise', { schema: roundBody }, async (req) =>
    engine.revise(req.params.id, req.body.round),
  );
  app.post<IdParams & { Body: { phase: string; round?: number; met: string[] } }>(
    '/api/sessions/:id/check',
    { schema: body({ phase: str, round: { type: 'integer' }, met: { type: 'array', items: str } }, ['phase', 'met']) },
    async (req) => engine.finishCheck(req.params.id, req.body),
  );
  app.post<IdParams & { Body: { phase: string } }>('/api/sessions/:id/give-up', { schema: body({ phase: str }, ['phase']) }, async (req) =>
    engine.giveUp(req.params.id, req.body.phase),
  );
  app.post<IdParams & { Body: { code: string } }>('/api/sessions/:id/rtl', { schema: body({ code: str }, ['code']) }, async (req) =>
    engine.submitRtl(req.params.id, req.body.code),
  );
  app.post<IdParams>('/api/sessions/:id/review', async (req) => engine.runReview(req.params.id));
  app.post<{ Params: { id: string; index: string }; Body: { code?: string; answer?: string; notes?: string } }>(
    '/api/sessions/:id/followups/:index',
    {
      schema: {
        params: { type: 'object', properties: { id: str, index: { type: 'string', pattern: '^[0-9]+$' } }, required: ['id', 'index'] },
        ...body({ code: str, answer: str, notes: str }, []),
      },
    },
    async (req) => engine.submitFollowup(req.params.id, Number(req.params.index), req.body),
  );

  const grader = opts.grader;
  if (grader) {
    // The grader chosen in the top bar; it applies to the next submission of any session.
    app.get('/api/grader', async () => grader.info());
    app.put<{ Body: GraderChoice }>(
      '/api/grader',
      { schema: body({ provider: { type: 'string', enum: ['self', 'claude', 'codex'] }, model: { type: 'string', minLength: 1 } }, ['provider', 'model']) },
      async (req) => grader.choose({ provider: req.body.provider, model: req.body.model }),
    );
  }

  const notes = opts.notes;
  if (notes) {
    // Autosaves and versions run one at a time, so a version never commits half of an autosave.
    const lock = createLock();
    type SlugParams = { Params: { slug: string } };
    const slugOf = (slug: string): string => {
      if (!SLUG.test(slug)) throw new ValidationError('Invalid note name');
      return slug;
    };
    app.get('/api/notes', async () => notes.store.list());
    app.post<{ Body: { title: string; category: string } }>('/api/notes', { schema: body({ title: str, category: str }, ['title', 'category']) }, async (req) =>
      notes.store.create(req.body),
    );
    app.get<SlugParams>('/api/notes/:slug', async (req) => notes.store.read(slugOf(req.params.slug)));
    app.put<SlugParams & { Body: NoteUpdate }>(
      '/api/notes/:slug',
      { schema: body({ title: str, category: str, tags: { type: 'array', items: str }, note: str, scene: str, code: str }, []) },
      async (req) => {
        const slug = slugOf(req.params.slug);
        return lock(() => notes.store.update(slug, req.body));
      },
    );
    app.post<SlugParams & { Body: { code: string } }>('/api/notes/:slug/lint', { schema: body({ code: str }, ['code']) }, async (req) => {
      notes.store.read(slugOf(req.params.slug));
      return notes.lint(req.body.code);
    });
    app.post<SlugParams & { Body: { pngBase64: string } }>('/api/notes/:slug/versions', { schema: body({ pngBase64: str }, ['pngBase64']) }, async (req) => {
      const slug = slugOf(req.params.slug);
      notes.store.read(slug);
      return lock(() => notes.versioner.save(slug, req.body.pngBase64));
    });
  }

  const sendFile = (reply: FastifyReply, id: string, sub: string | undefined, name: string) => {
    if (!FILE_NAME.test(name) || (sub !== undefined && !FOLLOWUP_DIR.test(sub))) return reply.code(400).send({ error: 'Invalid file name' });
    if (!SERVABLE.test(name)) return reply.code(404).send({ error: 'Not available' });
    const path = engine.sessionFile(id, sub ? `${sub}/${name}` : name);
    const type = CONTENT_TYPES[extname(name)] ?? 'application/octet-stream';
    if (extname(name) === '.vcd') void reply.header('content-disposition', `attachment; filename="${name}"`);
    return reply.type(type).send(readFileSync(path));
  };
  app.get<{ Params: { id: string; name: string } }>('/api/sessions/:id/files/:name', async (req, reply) => sendFile(reply, req.params.id, undefined, req.params.name));
  app.get<{ Params: { id: string; sub: string; name: string } }>('/api/sessions/:id/files/:sub/:name', async (req, reply) =>
    sendFile(reply, req.params.id, req.params.sub, req.params.name),
  );

  if (opts.staticDir) {
    void app.register(fastifyStatic, { root: opts.staticDir });
    // Client-side routes (e.g. /history) get index.html; unknown /api routes stay JSON 404s.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Not found' });
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'Not found' }));
  }

  return app;
}
