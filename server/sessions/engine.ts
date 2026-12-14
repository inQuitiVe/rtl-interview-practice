import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type {
  FollowupState, PhaseKey, Problem, ProblemSummary, SessionRecord, SessionState, SessionSummary, SessionView, Settings, SimResult, TodayPicks,
} from '../../shared/types.ts';
import { toPublicProblem } from '../problems/bank.ts';
import { followupDirName, type Judge } from '../judge/judges.ts';
import { extractSceneText } from '../judge/sceneText.ts';
import type { SimOptions } from '../sim/verilator.ts';
import { applyGateResult } from './gate.ts';
import { scorePhases } from './scoring.ts';
import { clockEnd, loadPresence, markSeen } from './presence.ts';
import { buildRecord } from './record.ts';
import { createSessionDir, listStateDirs, loadState, saveState } from './store.ts';
import { computeTimes } from './timer.ts';
import { pickToday } from './today.ts';

export class PhaseError extends Error { name = 'PhaseError'; }
export class ValidationError extends Error { name = 'ValidationError'; }
export class BusyError extends Error { name = 'BusyError'; }
export class NotFoundError extends Error { name = 'NotFoundError'; }

export interface EngineDeps {
  settings: Settings;
  problems: Problem[];
  judge: Judge;
  simulate: (o: SimOptions) => Promise<SimResult>;
  lint: (files: string[], top: string) => Promise<string[]>;
  now: () => number;
}

export interface Engine {
  start(problemId: string): Promise<SessionView>;
  view(id: string): SessionView;
  /** A sign of life from the open session page; `away` says whether it closed an away interval. Not locked: answered during an AI call. */
  heartbeat(id: string): { away: boolean };
  submitWhiteboard(id: string, i: { pngBase64: string; scene: unknown; ports: string; tradeoffs: string }): Promise<SessionView>;
  appeal(id: string): Promise<SessionView>;
  submitRtl(id: string, code: string): Promise<{ view: SessionView; sim: SimResult }>;
  runReview(id: string): Promise<SessionView>;
  /** Gives up on the RTL phase or a code follow-up: recorded as not passed, the session moves on. PhaseError elsewhere. */
  giveUp(id: string, phase: string): Promise<SessionView>;
  submitFollowup(id: string, index: number, i: { code?: string; answer?: string; notes?: string }): Promise<{ view: SessionView; sim?: SimResult }>;
  latestWhiteboard(id: string): { scene: unknown; ports: string; tradeoffs: string } | null;
  /** The user's work so far: graded whiteboard rounds, testbench runs, follow-ups reached. NotFoundError for an unknown id. */
  record(id: string): SessionRecord;
  listProblems(): ProblemSummary[];
  /** The banner picks: a never-tried problem (stable for the local day) and the weakest earlier result to review. */
  today(): TodayPicks;
  listSessions(): SessionSummary[];
  /**
   * Moves every session of one problem into <sessionsDir>/_deleted/ (moved, never erased), which resets
   * its best time, attempts and last-practiced date. BusyError, moving nothing, if a request for one of
   * them is in flight; NotFoundError for an unknown problem.
   */
  deleteProblemSessions(problemId: string): { deleted: number };
  /** Absolute path of a file inside the session folder (rel may be "name" or "followup-NN/name"); NotFoundError if absent. */
  sessionFile(id: string, rel: string): string;
}

const SESSION_ID = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{6}(-[0-9]+)?_[A-Za-z0-9][A-Za-z0-9_-]*$/;
const followupIndexOf = (phase: PhaseKey): number | undefined => (phase.startsWith('followup-') ? Number(phase.slice('followup-'.length)) : undefined);
const gaveUpAny = (st: SessionState): boolean => !!st.rtl.gaveUp || st.followups.some((f) => f.gaveUp);
const blank = (s: string | undefined) => !s || s.trim() === '';

function latestRound(dir: string): number | undefined {
  const rounds = readdirSync(dir).flatMap((f) => {
    const m = /^whiteboard-r(\d+)\.fields\.json$/.exec(f);
    return m ? [Number(m[1])] : [];
  });
  return rounds.length ? Math.max(...rounds) : undefined;
}

export function createEngine(d: EngineDeps): Engine {
  const { settings: s } = d;
  const inFlight = new Set<string>();

  const problemOf = (problemId: string): Problem => {
    const p = d.problems.find((x) => x.meta.id === problemId);
    if (!p) throw new NotFoundError(`Unknown problem "${problemId}"`);
    return p;
  };
  const dirOf = (id: string): string => {
    const dir = join(s.sessionsDir, id);
    if (!SESSION_ID.test(id) || !existsSync(join(dir, 'state.json'))) throw new NotFoundError(`Unknown session "${id}"`);
    return dir;
  };
  /**
   * Stands in for the last sign of life of a session from before presence tracking: the later of its last timer
   * event and the last save of its state.json (every action that changes a session saves it, e.g. a testbench run).
   */
  const lastActionAt = (dir: string, state: SessionState = loadState(dir)): number =>
    Math.max(state.events.at(-1)?.at ?? 0, statSync(join(dir, 'state.json')).mtimeMs);
  /** dirOf plus a sign of life: every request for a session counts as one. */
  const seen = (id: string): string => {
    const dir = dirOf(id);
    markSeen(dir, d.now(), () => lastActionAt(dir));
    return dir;
  };
  const load = (id: string) => {
    const dir = seen(id);
    const state = loadState(dir);
    return { dir, state, problem: problemOf(state.problemId) };
  };
  const setPhase = (state: SessionState, phase: PhaseKey) => {
    state.phase = phase;
    state.events.push({ at: d.now(), type: 'phase_start', phase });
  };
  const nextAfterFollowup = (problem: Problem, index: number): PhaseKey => (index + 1 < problem.followups.length ? `followup-${index + 1}` : 'done');

  /** One mutating action per session at a time; checked before the first await so a double click is refused. */
  async function locked<T>(id: string, fn: () => Promise<T>): Promise<T> {
    if (inFlight.has(id)) throw new BusyError('Another request for this session is still running');
    inFlight.add(id);
    try {
      return await fn();
    } finally {
      inFlight.delete(id);
    }
  }

  /**
   * Brackets a judge call with ai_start/ai_end (the timer pauses) and saves state on both sides.
   * A failed call records no ai_end: the clock stays paused while the error and Retry are shown
   * (spec §6.4), until a later call succeeds or the phase changes.
   */
  async function withAi<T>(dir: string, state: SessionState, fn: () => Promise<T>): Promise<T> {
    state.events.push({ at: d.now(), type: 'ai_start', phase: state.phase });
    saveState(dir, state);
    const result = await fn();
    state.events.push({ at: d.now(), type: 'ai_end', phase: state.phase });
    saveState(dir, state);
    return result;
  }

  /** Runs one testbench attempt from `subdir` ('' or 'followup-NN'); files are named for the attempt. */
  async function simulateAttempt(dir: string, subdir: string, attempt: number, code: string, tbDir: string): Promise<{ sim: SimResult; rtlRel: string }> {
    const work = subdir ? join(dir, subdir) : dir;
    mkdirSync(work, { recursive: true });
    const rel = (f: string) => (subdir ? `${subdir}/${f}` : f);
    const rtlFile = join(work, `rtl-attempt-${attempt}.sv`);
    writeFileSync(rtlFile, code);
    const sim = await d.simulate({ rtlFiles: [rtlFile], tbDir, workDir: work, buildTimeoutMs: s.simBuildTimeoutMs, runTimeoutMs: s.simRunTimeoutMs });
    writeFileSync(join(work, `sim-attempt-${attempt}.log`), sim.log);
    writeFileSync(join(work, `sim-attempt-${attempt}.json`), JSON.stringify({ status: sim.status, tests: sim.tests }));
    if (sim.vcdPath && existsSync(sim.vcdPath)) {
      renameSync(sim.vcdPath, join(work, `sim-attempt-${attempt}.vcd`));
      sim.vcdPath = rel(`sim-attempt-${attempt}.vcd`);
    } else {
      delete sim.vcdPath;
    }
    return { sim, rtlRel: rel(`rtl-attempt-${attempt}.sv`) };
  }

  /** A finished code phase's file: its passing one, or the last attempt of a phase the user gave up on (none if it had no attempts). */
  function carriedFile(p: { lastPassingFile?: string; gaveUp?: boolean; attempts: number }, subdir: string): string | undefined {
    if (p.lastPassingFile) return p.lastPassingFile;
    if (p.gaveUp && p.attempts > 0) return `${subdir ? `${subdir}/` : ''}rtl-attempt-${p.attempts}.sv`;
    return undefined;
  }

  function starterCode(dir: string, state: SessionState, index: number): string | undefined {
    for (let j = index - 1; j >= 0; j--) {
      const f = state.followups[j];
      const file = f.type === 'code' ? carriedFile(f, followupDirName(j)) : undefined;
      if (file) return readFileSync(join(dir, file), 'utf8');
    }
    const file = carriedFile(state.rtl, '');
    return file ? readFileSync(join(dir, file), 'utf8') : undefined;
  }

  function buildView(dir: string, raw: SessionState, problem: Problem): SessionView {
    const done = raw.phase === 'done';
    const current = followupIndexOf(raw.phase);
    const reached = done ? Infinity : (current ?? -1);
    // Hide what the user has not reached yet: AI observations and missed plus points until the end,
    // and the ids of follow-ups not yet started (they name the question).
    const state: SessionState = {
      ...raw,
      whiteboard: { ...raw.whiteboard, observations: done ? raw.whiteboard.observations : [], missingPlus: done ? raw.whiteboard.missingPlus : [] },
      followups: raw.followups.map((f, i): FollowupState => (i <= reached ? f : { ...f, id: `#${i + 1}` })),
    };
    let currentFollowup: SessionView['currentFollowup'];
    if (current !== undefined) {
      const f = problem.followups[current];
      currentFollowup = { index: current, id: f.id, type: f.type, title: f.title, prompt: f.prompt };
      if (f.type === 'code') currentFollowup.starterCode = starterCode(dir, raw, current);
    }
    const now = d.now();
    const t = computeTimes(raw.events, now, loadPresence(dir).away);
    return {
      state,
      problem: toPublicProblem(problem),
      currentFollowup,
      times: {
        byPhase: t.byPhase,
        totalActiveMs: t.totalActiveMs,
        overtime: t.totalActiveMs > problem.meta.suggestedMinutes * 60_000,
        pausedForAi: t.aiOpen,
        computedAt: now,
      },
      scores: scorePhases(raw, problem.rubric),
    };
  }

  /** Times for the listings: the clock stops at the last sign of life of a session nobody has open. */
  const timesOf = (name: string, st: SessionState, now: number) => {
    const dir = join(s.sessionsDir, name);
    const p = loadPresence(dir);
    return computeTimes(st.events, clockEnd(p, now, p.lastSeenAt === undefined ? lastActionAt(dir, st) : undefined), p.away);
  };

  const view = (id: string): SessionView => {
    const { dir, state, problem } = load(id);
    return buildView(dir, state, problem);
  };

  return {
    async start(problemId) {
      const problem = problemOf(problemId);
      const at = d.now();
      const { id, dir } = createSessionDir(s.sessionsDir, problemId, new Date(at));
      const state: SessionState = {
        id,
        problemId,
        createdAt: new Date(at).toISOString(),
        phase: 'whiteboard',
        events: [{ at, type: 'phase_start', phase: 'whiteboard' }],
        whiteboard: { round: 0, passed: false, completedWithHints: false, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] },
        rtl: { attempts: 0, passed: false, lintWarnings: [] },
        followups: problem.followups.map((f) => ({ id: f.id, type: f.type, attempts: 0, passed: false })),
      };
      saveState(dir, state);
      markSeen(dir, at);
      return buildView(dir, state, problem);
    },

    view,

    heartbeat: (id) => {
      const dir = dirOf(id);
      return markSeen(dir, d.now(), () => lastActionAt(dir));
    },

    submitWhiteboard(id, i) {
      return locked(id, async () => {
        const { dir, state, problem } = load(id);
        if (state.phase !== 'whiteboard') throw new PhaseError('The whiteboard phase is over');
        if (blank(i.ports)) throw new ValidationError('Ports is required');
        if (blank(i.tradeoffs)) throw new ValidationError('Tradeoffs is required');
        const png = Buffer.from(i.pngBase64.replace(/^data:image\/png;base64,/, ''), 'base64');
        if (png.length === 0) throw new ValidationError('The whiteboard image is missing');
        const round = state.whiteboard.round + 1;
        const pngPath = join(dir, `whiteboard-r${round}.png`);
        writeFileSync(pngPath, png);
        writeFileSync(join(dir, `whiteboard-r${round}.excalidraw`), JSON.stringify(i.scene ?? null));
        writeFileSync(join(dir, `whiteboard-r${round}.fields.json`), JSON.stringify({ ports: i.ports, tradeoffs: i.tradeoffs }));
        const result = await withAi(dir, state, () =>
          d.judge.whiteboard({ sessionDir: dir, round, problem, ports: i.ports, tradeoffs: i.tradeoffs, sceneText: extractSceneText(i.scene), pngPath }),
        );
        const { wb, advance } = applyGateResult(state.whiteboard, problem.rubric.whiteboard, result);
        state.whiteboard = wb;
        if (advance) setPhase(state, 'rtl');
        saveState(dir, state);
        return buildView(dir, state, problem);
      });
    },

    appeal(id) {
      return locked(id, async () => {
        const { dir, state, problem } = load(id);
        const wb = state.whiteboard;
        if (state.phase !== 'whiteboard' || wb.round < 1 || wb.passed || wb.completedWithHints || wb.visibleHints.length === 0) {
          throw new PhaseError('An appeal is only possible right after a failed whiteboard round');
        }
        state.whiteboard = { ...wb, appealed: true, passed: true, visibleHints: [] };
        setPhase(state, 'rtl');
        saveState(dir, state);
        return buildView(dir, state, problem);
      });
    },

    submitRtl(id, code) {
      return locked(id, async () => {
        const { dir, state, problem } = load(id);
        if (state.phase !== 'rtl') throw new PhaseError('RTL is not open in this phase');
        if (blank(code)) throw new ValidationError('The RTL is empty');
        const attempt = state.rtl.attempts + 1;
        const { sim, rtlRel } = await simulateAttempt(dir, '', attempt, code, join(problem.dir, 'tb'));
        state.rtl.attempts = attempt;
        if (sim.status === 'pass') {
          state.rtl.passed = true;
          state.rtl.lastPassingFile = rtlRel;
          state.rtl.lintWarnings = await d.lint([join(dir, rtlRel)], problem.meta.topModule);
          setPhase(state, 'review');
        }
        saveState(dir, state);
        return { view: buildView(dir, state, problem), sim };
      });
    },

    runReview(id) {
      return locked(id, async () => {
        const { dir, state, problem } = load(id);
        if (state.phase !== 'review' || !state.rtl.lastPassingFile) throw new PhaseError('The code review is not open in this phase');
        const rtlCode = readFileSync(join(dir, state.rtl.lastPassingFile), 'utf8');
        state.review = await withAi(dir, state, () => d.judge.codeReview({ sessionDir: dir, problem, rtlCode, lintWarnings: state.rtl.lintWarnings }));
        setPhase(state, problem.followups.length > 0 ? 'followup-0' : 'done');
        saveState(dir, state);
        return buildView(dir, state, problem);
      });
    },

    submitFollowup(id, index, i) {
      return locked(id, async () => {
        const { dir, state, problem } = load(id);
        if (state.phase !== `followup-${index}`) throw new PhaseError(`Follow-up ${index + 1} is not open in this phase`);
        const f = problem.followups[index];
        const fs = state.followups[index];
        const sub = followupDirName(index);
        if (i.notes !== undefined) fs.notes = i.notes;

        if (f.type === 'code') {
          if (blank(i.code)) throw new ValidationError('The RTL is empty');
          const attempt = fs.attempts + 1;
          const { sim, rtlRel } = await simulateAttempt(dir, sub, attempt, i.code!, join(problem.dir, 'followups', f.dir, 'tb'));
          fs.attempts = attempt;
          if (sim.status === 'pass') {
            fs.passed = true;
            fs.lastPassingFile = rtlRel;
            setPhase(state, nextAfterFollowup(problem, index));
          }
          saveState(dir, state);
          return { view: buildView(dir, state, problem), sim };
        }

        if (blank(i.answer)) throw new ValidationError('The answer is empty');
        mkdirSync(join(dir, sub), { recursive: true });
        writeFileSync(join(dir, sub, 'answer.md'), i.answer!);
        const r = await withAi(dir, state, () => d.judge.discussion({ sessionDir: dir, problem, followupIndex: index, answer: i.answer! }));
        Object.assign(fs, { attempts: 1, passed: true, score: r.score, feedback: r.feedback, referencePoints: f.points.map((p) => p.point) });
        setPhase(state, nextAfterFollowup(problem, index));
        saveState(dir, state);
        return { view: buildView(dir, state, problem) };
      });
    },

    giveUp(id, phase) {
      return locked(id, async () => {
        const { dir, state, problem } = load(id);
        if (state.phase !== phase) throw new PhaseError('This session is no longer in that phase');
        const index = followupIndexOf(state.phase);
        if (state.phase === 'rtl') {
          state.rtl.gaveUp = true;
          setPhase(state, problem.followups.length > 0 ? 'followup-0' : 'done');
        } else if (index !== undefined && problem.followups[index].type === 'code') {
          state.followups[index].gaveUp = true;
          setPhase(state, nextAfterFollowup(problem, index));
        } else {
          throw new PhaseError('Giving up is only possible in the RTL phase or a code follow-up');
        }
        saveState(dir, state);
        return buildView(dir, state, problem);
      });
    },

    latestWhiteboard(id) {
      const dir = seen(id);
      const round = latestRound(dir);
      if (round === undefined) return null;
      const fields = JSON.parse(readFileSync(join(dir, `whiteboard-r${round}.fields.json`), 'utf8')) as { ports: string; tradeoffs: string };
      const scenePath = join(dir, `whiteboard-r${round}.excalidraw`);
      const scene: unknown = existsSync(scenePath) ? JSON.parse(readFileSync(scenePath, 'utf8')) : null;
      return { scene, ports: fields.ports, tradeoffs: fields.tradeoffs };
    },

    record(id) {
      const { dir, state, problem } = load(id);
      return buildRecord(dir, state, problem);
    },

    listProblems() {
      const now = d.now();
      const states = listStateDirs(s.sessionsDir);
      return d.problems.map((p) => {
        const mine = states.filter((f) => f.state.problemId === p.meta.id);
        const doneTimes = mine.filter((f) => f.state.phase === 'done' && !gaveUpAny(f.state)).map((f) => timesOf(f.name, f.state, now).totalActiveMs);
        const summary: ProblemSummary = { meta: p.meta, attempts: mine.length };
        if (mine.length) summary.lastPracticedAt = mine[0].state.createdAt;
        if (doneTimes.length) summary.bestTotalMs = Math.min(...doneTimes);
        return summary;
      });
    },

    today() {
      const states = listStateDirs(s.sessionsDir);
      const records = d.problems.map((p) => {
        const latest = states.find((f) => f.state.problemId === p.meta.id);
        return { problemId: p.meta.id, latest: latest && { state: latest.state, scores: scorePhases(latest.state, p.rubric) } };
      });
      return pickToday(records, d.now());
    },

    sessionFile(id, rel) {
      const dir = resolve(seen(id)); // absolute, so the containment check below holds for a relative sessionsDir
      const path = resolve(dir, rel);
      if (!path.startsWith(dir + sep) || !existsSync(path)) throw new NotFoundError(`No file "${rel}" in session "${id}"`);
      return path;
    },

    // Synchronous on purpose: no other request can start between the busy check and the moves.
    deleteProblemSessions(problemId) {
      problemOf(problemId);
      // By folder name, not state.id: a folder copied or restored by hand can differ from its id. Locked
      // requests always use the folder named by the id (dirOf), so the name is also the busy key.
      const mine = listStateDirs(s.sessionsDir).filter((f) => f.state.problemId === problemId);
      if (mine.some((f) => inFlight.has(f.name))) throw new BusyError('A request for one of these sessions is still running');
      const trash = join(s.sessionsDir, '_deleted');
      if (mine.length) mkdirSync(trash, { recursive: true });
      for (const { name } of mine) {
        let target = name;
        for (let n = 2; existsSync(join(trash, target)); n++) target = `${name}-${n}`;
        renameSync(join(s.sessionsDir, name), join(trash, target));
      }
      return { deleted: mine.length };
    },

    listSessions() {
      const now = d.now();
      return listStateDirs(s.sessionsDir).map(({ name, state: st }) => {
        const p = d.problems.find((x) => x.meta.id === st.problemId);
        const totalActiveMs = timesOf(name, st, now).totalActiveMs;
        const flags: string[] = [];
        if (st.whiteboard.completedWithHints) flags.push('completed-with-hints');
        if (st.whiteboard.appealed) flags.push('appealed');
        if (st.rtl.gaveUp) flags.push('gave-up-rtl');
        st.followups.forEach((f, i) => {
          if (f.gaveUp) flags.push(`gave-up-followup-${i + 1}`);
        });
        if (p && totalActiveMs > p.meta.suggestedMinutes * 60_000) flags.push('overtime');
        return {
          id: st.id, problemId: st.problemId, title: p?.meta.title ?? st.problemId, createdAt: st.createdAt, phase: st.phase,
          totalActiveMs, whiteboardRounds: st.whiteboard.round, rtlAttempts: st.rtl.attempts, flags,
        };
      });
    },
  };
}
