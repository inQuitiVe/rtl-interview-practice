export type Difficulty = 'easy' | 'medium' | 'hard';
/** The blocks of the die; labels and order are in shared/blocks.ts. */
export type BlockId = 'io' | 'clock' | 'flow' | 'arb' | 'mem' | 'logic';
export interface CompanyRef { name: string; source: string; note?: string }
export interface ProblemMeta {
  id: string; title: string; difficulty: Difficulty; tags: string[]; companies: CompanyRef[]; suggestedMinutes: number; topModule: string;
  block: BlockId;
  /** The short name on the problem's cell: 1 to 6 characters, unique in the bank. */
  mark: string;
}
export interface WhiteboardPoint { id: string; level: 'must' | 'plus'; point: string; hints: string[] }
export interface ReviewPoint { id: string; point: string }
export interface Rubric { whiteboard: WhiteboardPoint[]; code_review: ReviewPoint[] }
export interface Followup { id: string; dir: string; type: 'code' | 'discussion'; title: string; prompt: string; topModule?: string; points: ReviewPoint[] }
export interface Problem { meta: ProblemMeta; statement: string; rubric: Rubric; dir: string; followups: Followup[] }
export interface PublicProblem { meta: ProblemMeta; statement: string; followupCount: number }

export interface TestCaseResult { name: string; passed: boolean; cycle?: number; expected?: string; got?: string }
export type SimStatus = 'pass' | 'fail' | 'compile_error' | 'timeout';
export interface SimResult { status: SimStatus; tests: TestCaseResult[]; log: string; vcdPath?: string }

export interface WhiteboardJudgeResult { missing: string[]; satisfied: string[]; observations: string }
export interface CodeReviewResult {
  score: number; comments: string; met: string[]; unmet: string[];
  /** Set when the user checked against the rubric points; `missed` holds the points left unticked. */
  selfChecked?: true; missed?: string[];
}
export interface DiscussionResult { score: number; feedback: string; met: string[]; unmet: string[] }

export type PhaseKey = 'whiteboard' | 'rtl' | 'review' | `followup-${number}` | 'done';
export interface TimerEvent { at: number; type: 'phase_start' | 'ai_start' | 'ai_end'; phase: PhaseKey }
export interface PhaseTime { activeMs: number; aiWaitMs: number }

export interface WhiteboardState {
  round: number; passed: boolean; completedWithHints: boolean; appealed: boolean;
  visibleHints: { pointId: string; text: string }[]; revealedPoints: string[]; missingPlus: string[]; observations: string[];
  /** The latest round was a self-check, not an AI verdict. */
  selfChecked?: true;
}
export interface RtlState { attempts: number; passed: boolean; lastPassingFile?: string; lintWarnings: string[]; gaveUp?: boolean }
export interface FollowupState {
  id: string; type: 'code' | 'discussion'; attempts: number; passed: boolean; score?: number;
  feedback?: string; referencePoints?: string[]; notes?: string; lastPassingFile?: string; gaveUp?: boolean;
  selfChecked?: true; missed?: string[];
}
export interface SessionState {
  id: string; problemId: string; createdAt: string; phase: PhaseKey; events: TimerEvent[];
  whiteboard: WhiteboardState; rtl: RtlState; review?: CodeReviewResult; followups: FollowupState[];
  /** A self-check is open on the work just submitted; the phase says which. The clock is paused. */
  selfCheck?: { step: 'questions' | 'points' };
}

/**
 * How a problem's cell stands on the die, from its latest finished session: no such session, RTL passed,
 * RTL passed with nothing to improve, or RTL not passed / a follow-up given up. Computed in server/sessions/standing.ts.
 */
export type Standing = 'unplaced' | 'placed' | 'gold' | 'hot';
/** One reason a finished session is not gold. */
export type GoldMiss = 'rtl-not-passed' | 'followup-gave-up' | 'overtime' | 'whiteboard-help' | 'low-average';

export interface PhaseScores { whiteboard?: number; rtl?: number; review?: number; followups: (number | undefined)[] }
export interface CheckPoint { id: string; point: string; level?: 'must' | 'plus' }
/** What an open self-check shows. The points are sent only in the second form. */
export type CheckView = { step: 'questions'; questions: string[] } | { step: 'points'; points: CheckPoint[]; answer?: string };
export interface SessionView {
  state: SessionState; // whiteboard.observations is [] unless phase === 'done'
  problem: PublicProblem;
  currentFollowup?: { index: number; id: string; type: 'code' | 'discussion'; title: string; prompt: string;
    /** Only for code: the module the follow-up asks for, and the code its editor opens with. */
    topModule?: string; starterCode?: string };
  times: {
    byPhase: Partial<Record<PhaseKey, PhaseTime>>; totalActiveMs: number; overtime: boolean;
    /** An AI call is running, or the last one failed and no retry has succeeded yet, or a self-check is open: the clock is paused. */
    pausedForAi: boolean;
    /** The server clock when these times were computed; the page runs its live clock from it. */
    computedAt: number;
  };
  scores: PhaseScores;
  /** The next submission opens a self-check instead of calling an AI. */
  selfGraded: boolean;
  check?: CheckView;
  /** What this session did to the cell; only when phase === 'done'. */
  result?: { standing: Standing; goldMisses: GoldMiss[] };
}
export interface ProblemSummary {
  meta: ProblemMeta; attempts: number; lastPracticedAt?: string; bestTotalMs?: number;
  standing: Standing;
  finishedSessions: number;
  /** Average phase score of the latest finished session. */
  lastAverageScore?: number;
  /** ISO time at which the latest finished session reached `done`. */
  lastFinishedAt?: string;
  /** The newest session, when it is unfinished. */
  resumeSessionId?: string;
}
export type ReviewReason = 'rtl-gave-up' | 'rtl-not-passed' | 'followup-gave-up' | 'whiteboard-help' | 'scores';
/** `reason` and the score are of the latest finished session; `lastPracticedAt` is of the newest one of any phase, as in ProblemSummary. */
export interface ReviewPick { problemId: string; reason: ReviewReason; averageScore?: number; lastPracticedAt: string; standing: Standing }
/** The home page's "Today" card: one problem with no finished session and one to review. */
export interface TodayPicks { newProblemId?: string; review?: ReviewPick }
/** `days`: 70 entries, oldest first, the last one is `today`. Days are 'YYYY-MM-DD' in the server's local time. */
export interface Progress { today: string; streakDays: number; lastFinishedDay?: string; days: { day: string; finished: number }[] }
export interface SessionSummary {
  id: string; problemId: string; title: string; createdAt: string; phase: PhaseKey;
  totalActiveMs: number; whiteboardRounds: number; rtlAttempts: number; flags: string[];
}

/** What followed a graded whiteboard round, replayed from its saved AI result or self-check. */
export type RoundOutcome =
  | { kind: 'passed' }
  | { kind: 'hints'; hints: string[]; appealed: boolean }
  | { kind: 'revealed'; points: string[] }
  | { kind: 'checking' }
  | { kind: 'unknown' };
/** One graded whiteboard round. `image` is a session file name, absent if the file is gone. */
export interface WhiteboardRoundRecord { round: number; image?: string; ports: string; tradeoffs: string; outcome: RoundOutcome }
export interface RunSummary { status: SimStatus; passed: number; total: number }
/** One testbench run. Paths are relative to the session folder; `result` is absent when none was saved or readable. */
export interface RunRecord { attempt: number; file: string; code?: string; result?: RunSummary; log?: string; vcd?: string }
/** A follow-up's question; the record carries it only once the follow-up was answered. */
export interface FollowupQuestion { title: string; prompt: string }
export type FollowupRecord =
  | { index: number; type: 'code'; runs: RunRecord[]; notes?: string; question?: FollowupQuestion }
  | { index: number; type: 'discussion'; answer?: string; question?: FollowupQuestion };
/** The user's own work in a session and the hints they were shown; nothing that is hidden during practice. */
export interface SessionRecord { whiteboard: WhiteboardRoundRecord[]; rtl: RunRecord[]; followups: FollowupRecord[] }

export interface Settings {
  claudeCommand: string; model: string | null; claudeTimeoutMs: number; simBuildTimeoutMs: number;
  simRunTimeoutMs: number; port: number; problemsDir: string; sessionsDir: string; logsDir: string;
  /** The codex CLI, for Codex graders. */
  codexCommand: string;
  /** Where the grader chosen in the top bar is remembered (git-ignored). */
  graderFile: string;
  /** Free notes, one folder per note (tracked in git). */
  notesDir: string;
}

/** Who grades: the user (self-check), a Claude model through `claude -p`, or a Codex model through `codex exec`. */
export type GraderProvider = 'self' | 'claude' | 'codex';
export interface GraderChoice { provider: GraderProvider; model: string }
export interface GraderModel extends GraderChoice { label: string }
export interface GraderInfo { current: GraderChoice; models: GraderModel[] }

/** A free note: a drawing and a piece of code kept together (notes/<slug>/). */
export interface NoteMeta { title: string; category: string; tags: string[]; created: string; updated: string }
export interface NoteSummary { slug: string; title: string; category: string; tags: string[]; updated: string }
export interface NoteContent { meta: NoteMeta; note: string; scene: string; code: string }
export interface NoteUpdate { title?: string; category?: string; tags?: string[]; note?: string; scene?: string; code?: string }
export interface NoteLint { errors: string[]; warnings: string[] }
export interface NoteVersionResult { committed: boolean; commit?: string; branch: string; pushed: boolean; pushError?: string }
