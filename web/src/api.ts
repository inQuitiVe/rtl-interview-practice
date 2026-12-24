import type { GraderChoice, GraderInfo, NoteContent, NoteLint, NoteSummary, NoteUpdate, NoteVersionResult, ProblemSummary, Progress, SessionRecord, SessionSummary, SessionView, SimResult, TodayPicks } from '../../shared/types.ts';

export class ApiError extends Error {
  status: number;
  kind?: string;
  constructor(status: number, message: string, kind?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.kind = kind;
  }
}

async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<T> {
  const hasBody = method === 'POST' || method === 'PUT';
  const res = await fetch(url, {
    method,
    headers: hasBody ? { 'content-type': 'application/json' } : undefined,
    body: hasBody ? JSON.stringify(body ?? {}) : undefined,
  });
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) {
    const err = data as { error?: string; kind?: string } | undefined;
    throw new ApiError(res.status, err?.error ?? (text || res.statusText), err?.kind);
  }
  return data as T;
}

const s = (id: string) => `/api/sessions/${encodeURIComponent(id)}`;
const n = (slug: string) => `/api/notes/${encodeURIComponent(slug)}`;

export interface WhiteboardBody { pngBase64: string; scene: unknown; ports: string; tradeoffs: string }
export interface FollowupBody { code?: string; answer?: string; notes?: string }

export const api = {
  listNotes: () => request<NoteSummary[]>('GET', '/api/notes'),
  createNote: (title: string, category: string) => request<{ slug: string }>('POST', '/api/notes', { title, category }),
  getNote: (slug: string) => request<NoteContent>('GET', n(slug)),
  /** Autosave: only the fields given are written. */
  saveNote: (slug: string, patch: NoteUpdate) => request<{ updated: string }>('PUT', n(slug), patch),
  lintNote: (slug: string, code: string) => request<NoteLint>('POST', `${n(slug)}/lint`, { code }),
  /** Commits the note (and pushes when the repo is on main). */
  saveNoteVersion: (slug: string, pngBase64: string) => request<NoteVersionResult>('POST', `${n(slug)}/versions`, { pngBase64 }),
  listProblems: () => request<ProblemSummary[]>('GET', '/api/problems'),
  today: () => request<TodayPicks>('GET', '/api/today'),
  /** The streak and the practice calendar. */
  progress: () => request<Progress>('GET', '/api/progress'),
  listSessions: () => request<SessionSummary[]>('GET', '/api/sessions'),
  /** Moves every attempt of one problem to sessions/_deleted/, which resets its best time. */
  deleteProblemSessions: (problemId: string) => request<{ deleted: number }>('DELETE', `/api/problems/${encodeURIComponent(problemId)}/sessions`),
  startSession: (problemId: string) => request<SessionView>('POST', '/api/sessions', { problemId }),
  getSession: (id: string) => request<SessionView>('GET', s(id)),
  async latestWhiteboard(id: string): Promise<{ scene: unknown; ports: string; tradeoffs: string } | null> {
    try {
      return await request('GET', `${s(id)}/whiteboard/latest`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },
  /** The user's work in a session: graded whiteboard rounds, testbench runs and follow-up answers. */
  record: (id: string) => request<SessionRecord>('GET', `${s(id)}/record`),
  submitWhiteboard: (id: string, body: WhiteboardBody) => request<SessionView>('POST', `${s(id)}/whiteboard`, body),
  /** Sign of life from the open session page; `away` is true when the gap since the last one was recorded as time away. */
  heartbeat: (id: string) => request<{ away: boolean }>('POST', `${s(id)}/heartbeat`),
  appeal: (id: string) => request<SessionView>('POST', `${s(id)}/appeal`),
  /** Self-check of the open submission. `round` and `phase` name what the page shows, so a stale page changes nothing. */
  showPoints: (id: string, round: number) => request<SessionView>('POST', `${s(id)}/check/points`, { round }),
  revise: (id: string, round: number) => request<SessionView>('POST', `${s(id)}/check/revise`, { round }),
  finishCheck: (id: string, body: { phase: string; round?: number; met: string[] }) => request<SessionView>('POST', `${s(id)}/check`, body),
  submitRtl: (id: string, code: string) => request<{ view: SessionView; sim: SimResult }>('POST', `${s(id)}/rtl`, { code }),
  /** `phase` is the phase being given up, so a stale page cannot give up a later one. */
  giveUp: (id: string, phase: string) => request<SessionView>('POST', `${s(id)}/give-up`, { phase }),
  runReview: (id: string) => request<SessionView>('POST', `${s(id)}/review`),
  submitFollowup: (id: string, index: number, body: FollowupBody) => request<{ view: SessionView; sim?: SimResult }>('POST', `${s(id)}/followups/${index}`, body),
  /** Who grades the next submission, and the choices on offer. */
  grader: () => request<GraderInfo>('GET', '/api/grader'),
  chooseGrader: (choice: GraderChoice) => request<GraderInfo>('PUT', '/api/grader', choice),
  /** URL of a session file such as "sim-attempt-2.vcd" or "followup-01/sim-attempt-1.vcd". */
  fileUrl: (id: string, rel: string) => `${s(id)}/files/${rel.split('/').map(encodeURIComponent).join('/')}`,
};
