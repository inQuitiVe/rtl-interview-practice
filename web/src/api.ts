import type { GraderChoice, GraderInfo, ProblemSummary, SessionRecord, SessionSummary, SessionView, SimResult, TodayPicks } from '../../shared/types.ts';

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

export interface WhiteboardBody { pngBase64: string; scene: unknown; ports: string; tradeoffs: string }
export interface FollowupBody { code?: string; answer?: string; notes?: string }

export const api = {
  listProblems: () => request<ProblemSummary[]>('GET', '/api/problems'),
  today: () => request<TodayPicks>('GET', '/api/today'),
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
  submitRtl: (id: string, code: string) => request<{ view: SessionView; sim: SimResult }>('POST', `${s(id)}/rtl`, { code }),
  /** `phase` is the phase being given up, so a stale page cannot give up a later one. */
  giveUp: (id: string, phase: string) => request<SessionView>('POST', `${s(id)}/give-up`, { phase }),
  runReview: (id: string) => request<SessionView>('POST', `${s(id)}/review`),
  submitFollowup: (id: string, index: number, body: FollowupBody) => request<{ view: SessionView; sim?: SimResult }>('POST', `${s(id)}/followups/${index}`, body),
  /** The grader model for AI calls, and the models on offer. */
  grader: () => request<GraderInfo>('GET', '/api/grader'),
  chooseGrader: (choice: GraderChoice) => request<GraderInfo>('PUT', '/api/grader', choice),
  /** URL of a session file such as "sim-attempt-2.vcd" or "followup-01/sim-attempt-1.vcd". */
  fileUrl: (id: string, rel: string) => `${s(id)}/files/${rel.split('/').map(encodeURIComponent).join('/')}`,
};
