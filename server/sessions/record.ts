import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
  FollowupRecord, Problem, RoundOutcome, RunRecord, RunSummary, SessionRecord, SessionState, SimResult, WhiteboardJudgeResult, WhiteboardRoundRecord,
  WhiteboardState,
} from '../../shared/types.ts';
import { followupDirName } from '../judge/judges.ts';
import { parseTbOutput } from '../sim/parseTbOutput.ts';
import { applyGateResult } from './gate.ts';

const EMPTY_WB: WhiteboardState = {
  round: 0, passed: false, completedWithHints: false, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [],
};

/** A file's text, or undefined if it is missing or unreadable. */
function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}
function readJson<T>(path: string): T | undefined {
  const text = readText(path);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

/**
 * The result of a run from before results were saved, read from its log (see runSimulation): the
 * timeout note, then the testbench's TEST/DONE lines, then the signs of a failed build.
 */
export function runResultFromLog(log: string): RunSummary | undefined {
  const { tests, done } = parseTbOutput(log);
  const passed = tests.filter((t) => t.passed).length;
  const total = tests.length;
  if (/^Simulation timed out after/m.test(log)) return { status: 'timeout', passed, total };
  if (total > 0 || done) return { status: done && total > 0 && passed === total ? 'pass' : 'fail', passed, total };
  if (/^%Error|^Could not start verilator|^Build timed out\./m.test(log)) return { status: 'compile_error', passed: 0, total: 0 };
  return undefined;
}

/**
 * What followed round `r`. The session state says how the last round ended, and holds the exact texts it
 * showed when they are still there; every earlier round failed, or the session would have moved on. A
 * self-checked round kept the questions it asked. They come before an AI result, which `npm run judge` may
 * have added later for the same round. Otherwise the hint texts of a failed round are rebuilt, by replaying
 * its saved verdict (a round's outcome depends only on its number and verdict). The replay uses the rubric
 * points the verdict names, so a point added to the rubric later never shows a hint the user did not see.
 */
function roundOutcome(dir: string, r: number, state: SessionState, problem: Problem): RoundOutcome {
  const wb = state.whiteboard;
  const last = r === wb.round;
  if (last && state.selfCheck && state.phase === 'whiteboard') return { kind: 'checking' };
  if (last && wb.completedWithHints) return { kind: 'revealed', points: wb.revealedPoints };
  if (last && wb.passed && !wb.appealed) return { kind: 'passed' };
  if (last && !wb.passed && wb.visibleHints.length > 0) return { kind: 'hints', hints: wb.visibleHints.map((h) => h.text), appealed: false };
  if (!last) {
    const asked = readJson<{ questions?: unknown }>(join(dir, `self-check-r${r}.json`))?.questions;
    if (Array.isArray(asked)) return { kind: 'hints', hints: asked.filter((t): t is string => typeof t === 'string'), appealed: false };
  }
  const verdict = readJson<WhiteboardJudgeResult>(join(dir, `ai-whiteboard-r${r}.json`));
  if (!verdict || !Array.isArray(verdict.missing) || !Array.isArray(verdict.satisfied)) return { kind: 'unknown' };
  const named = new Set([...verdict.missing, ...verdict.satisfied]);
  const replay = applyGateResult({ ...EMPTY_WB, round: r - 1 }, problem.rubric.whiteboard.filter((p) => named.has(p.id)), verdict).wb;
  return {
    kind: 'hints',
    hints: replay.visibleHints.map((h) => h.text).filter((t): t is string => typeof t === 'string'),
    appealed: last && wb.appealed,
  };
}

function whiteboardRounds(dir: string, state: SessionState, problem: Problem): WhiteboardRoundRecord[] {
  // Graded rounds only: files of a later round whose AI call failed are left out.
  return Array.from({ length: state.whiteboard.round }, (_, i) => {
    const r = i + 1;
    const fields = readJson<{ ports?: unknown; tradeoffs?: unknown }>(join(dir, `whiteboard-r${r}.fields.json`));
    const rec: WhiteboardRoundRecord = {
      round: r,
      ports: typeof fields?.ports === 'string' ? fields.ports : '',
      tradeoffs: typeof fields?.tradeoffs === 'string' ? fields.tradeoffs : '',
      outcome: roundOutcome(dir, r, state, problem),
    };
    if (existsSync(join(dir, `whiteboard-r${r}.png`))) rec.image = `whiteboard-r${r}.png`;
    return rec;
  });
}

/** Runs 1..attempts of one code phase, from `subdir` ('' or 'followup-NN'). */
function runs(dir: string, subdir: string, attempts: number, lastPassingFile: string | undefined): RunRecord[] {
  const rel = (f: string) => (subdir ? `${subdir}/${f}` : f);
  return Array.from({ length: attempts }, (_, i) => {
    const n = i + 1;
    const run: RunRecord = { attempt: n, file: rel(`rtl-attempt-${n}.sv`) };
    const code = readText(join(dir, run.file));
    if (code !== undefined) run.code = code;
    const saved = readJson<Pick<SimResult, 'status' | 'tests'>>(join(dir, rel(`sim-attempt-${n}.json`)));
    const logPath = join(dir, rel(`sim-attempt-${n}.log`));
    // Logs have no size limit, so one is read only for a run from before results were saved.
    let result: RunSummary | undefined;
    if (saved && Array.isArray(saved.tests)) {
      result = { status: saved.status, passed: saved.tests.filter((t) => t.passed).length, total: saved.tests.length };
    } else {
      const log = readText(logPath);
      if (log !== undefined) result = runResultFromLog(log);
    }
    if (run.file === lastPassingFile && result?.status !== 'pass') result = { passed: result?.passed ?? 0, total: result?.total ?? 0, status: 'pass' };
    if (result) run.result = result;
    if (existsSync(logPath)) run.log = rel(`sim-attempt-${n}.log`);
    if (existsSync(join(dir, rel(`sim-attempt-${n}.vcd`)))) run.vcd = rel(`sim-attempt-${n}.vcd`);
    return run;
  });
}

/** Follow-ups the user has reached: all of them once done, up to the current one before that. */
function reachedFollowups(state: SessionState): number {
  if (state.phase === 'done') return state.followups.length;
  return state.phase.startsWith('followup-') ? Number(state.phase.slice('followup-'.length)) + 1 : 0;
}

/**
 * The record of one session, read from its folder: every graded whiteboard round, every testbench run,
 * and the follow-ups reached. It carries only the user's own work and hints already shown, so it may be
 * served at any time. Missing or unreadable files leave their item out rather than failing.
 */
export function buildRecord(dir: string, state: SessionState, problem: Problem): SessionRecord {
  const followups = state.followups.slice(0, reachedFollowups(state)).map((f, index): FollowupRecord => {
    const sub = followupDirName(index);
    const asked = problem.followups[index];
    let rec: FollowupRecord;
    if (f.type === 'code') {
      rec = { index, type: 'code', runs: runs(dir, sub, f.attempts, f.lastPassingFile) };
      if (f.notes !== undefined) rec.notes = f.notes;
    } else {
      const answer = readText(join(dir, sub, 'answer.md'));
      rec = answer !== undefined ? { index, type: 'discussion', answer } : { index, type: 'discussion' };
    }
    const answered = rec.type === 'code' ? rec.runs.length > 0 : !!rec.answer?.trim();
    if (answered && asked) rec.question = { title: asked.title, prompt: asked.prompt };
    return rec;
  });
  return {
    whiteboard: whiteboardRounds(dir, state, problem),
    rtl: runs(dir, '', state.rtl.attempts, state.rtl.lastPassingFile),
    followups,
  };
}
