export type Difficulty = 'easy' | 'medium' | 'hard';
export interface CompanyRef { name: string; source: string; note?: string }
export interface ProblemMeta { id: string; title: string; difficulty: Difficulty; tags: string[]; companies: CompanyRef[]; suggestedMinutes: number; topModule: string }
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
export interface CodeReviewResult { score: number; comments: string; met: string[]; unmet: string[] }
export interface DiscussionResult { score: number; feedback: string; met: string[]; unmet: string[] }

export type PhaseKey = 'whiteboard' | 'rtl' | 'review' | `followup-${number}` | 'done';
export interface TimerEvent { at: number; type: 'phase_start' | 'ai_start' | 'ai_end'; phase: PhaseKey }
export interface PhaseTime { activeMs: number; aiWaitMs: number }

export interface WhiteboardState {
  round: number; passed: boolean; completedWithHints: boolean; appealed: boolean;
  visibleHints: { pointId: string; text: string }[]; revealedPoints: string[]; missingPlus: string[]; observations: string[];
}
export interface RtlState { attempts: number; passed: boolean; lastPassingFile?: string; lintWarnings: string[]; gaveUp?: boolean }
export interface FollowupState {
  id: string; type: 'code' | 'discussion'; attempts: number; passed: boolean; score?: number;
  feedback?: string; referencePoints?: string[]; notes?: string; lastPassingFile?: string; gaveUp?: boolean;
}
export interface SessionState {
  id: string; problemId: string; createdAt: string; phase: PhaseKey; events: TimerEvent[];
  whiteboard: WhiteboardState; rtl: RtlState; review?: CodeReviewResult; followups: FollowupState[];
}

export interface PhaseScores { whiteboard?: number; rtl?: number; review?: number; followups: (number | undefined)[] }
export interface SessionView {
  state: SessionState; // whiteboard.observations is [] unless phase === 'done'
  problem: PublicProblem;
  currentFollowup?: { index: number; id: string; type: 'code' | 'discussion'; title: string; prompt: string; starterCode?: string };
  times: {
    byPhase: Partial<Record<PhaseKey, PhaseTime>>; totalActiveMs: number; overtime: boolean;
    /** An AI call is running, or the last one failed and no retry has succeeded yet: the clock is paused. */
    pausedForAi: boolean;
    /** The server clock when these times were computed; the page runs its live clock from it. */
    computedAt: number;
  };
  scores: PhaseScores;
}
export interface ProblemSummary { meta: ProblemMeta; attempts: number; lastPracticedAt?: string; bestTotalMs?: number }
export type ReviewReason = 'rtl-gave-up' | 'rtl-not-passed' | 'followup-gave-up' | 'whiteboard-help' | 'scores';
export interface ReviewPick { problemId: string; reason: ReviewReason; averageScore?: number; lastPracticedAt: string }
/** The main page's "Today" banner: one never-tried problem and one to review. */
export interface TodayPicks { newProblemId?: string; review?: ReviewPick }
export interface SessionSummary {
  id: string; problemId: string; title: string; createdAt: string; phase: PhaseKey;
  totalActiveMs: number; whiteboardRounds: number; rtlAttempts: number; flags: string[];
}

export interface Settings {
  claudeCommand: string; model: string | null; claudeTimeoutMs: number; simBuildTimeoutMs: number;
  simRunTimeoutMs: number; port: number; problemsDir: string; sessionsDir: string; logsDir: string;
  /** The codex CLI, for Codex graders. */
  codexCommand: string;
  /** Where the grader chosen in the top bar is remembered (git-ignored). */
  graderFile: string;
}

/** Which AI grades: a Claude model through `claude -p`, or a Codex model through `codex exec`. */
export type GraderProvider = 'claude' | 'codex';
export interface GraderChoice { provider: GraderProvider; model: string }
export interface GraderModel extends GraderChoice { label: string }
export interface GraderInfo { current: GraderChoice; models: GraderModel[] }
