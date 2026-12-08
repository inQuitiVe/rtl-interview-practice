import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { SessionState, Settings } from '../../shared/types.ts';
import { loadProblem } from '../problems/bank.ts';
import { followupDirName, type Judge } from './judges.ts';
import { extractSceneText } from './sceneText.ts';

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`Could not read ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const latestNumbered = (dir: string, re: RegExp): number | undefined => {
  const ns = readdirSync(dir).flatMap((f) => {
    const m = re.exec(f);
    return m ? [Number(m[1])] : [];
  });
  return ns.length ? Math.max(...ns) : undefined;
};

/**
 * Re-grades one stage of a saved session from the files on disk (spec §6.4), for `npm run judge`.
 * Stages: `whiteboard` (latest round), `review`, `followup-<n>` (n as in the folder name, 1-based).
 * Reads state.json for the problem id; never writes it. The judge writes its own result file.
 */
export async function regrade(sessionDir: string, stage: string, s: Settings, judge: Judge): Promise<unknown> {
  const state = readJson(join(sessionDir, 'state.json')) as Partial<SessionState>;
  if (!state.problemId) throw new Error(`${join(sessionDir, 'state.json')} has no problemId`);
  const problem = loadProblem(s.problemsDir, state.problemId);

  if (stage === 'whiteboard') {
    const round = latestNumbered(sessionDir, /^whiteboard-r(\d+)\.fields\.json$/);
    if (round === undefined) throw new Error(`No saved whiteboard (whiteboard-r<N>.fields.json) in ${sessionDir}`);
    const fields = readJson(join(sessionDir, `whiteboard-r${round}.fields.json`)) as { ports?: string; tradeoffs?: string };
    const scenePath = join(sessionDir, `whiteboard-r${round}.excalidraw`);
    return judge.whiteboard({
      sessionDir,
      round,
      problem,
      ports: fields.ports ?? '',
      tradeoffs: fields.tradeoffs ?? '',
      sceneText: existsSync(scenePath) ? extractSceneText(readJson(scenePath)) : '',
      pngPath: join(sessionDir, `whiteboard-r${round}.png`),
    });
  }

  if (stage === 'review') {
    const latest = latestNumbered(sessionDir, /^rtl-attempt-(\d+)\.sv$/);
    const file = state.rtl?.lastPassingFile ?? (latest === undefined ? undefined : `rtl-attempt-${latest}.sv`);
    if (!file) throw new Error(`No RTL attempt (rtl-attempt-<N>.sv) in ${sessionDir}`);
    const rtlCode = readFileSync(isAbsolute(file) ? file : join(sessionDir, file), 'utf8');
    return judge.codeReview({ sessionDir, problem, rtlCode, lintWarnings: state.rtl?.lintWarnings ?? [] });
  }

  const m = /^followup-(\d+)$/.exec(stage);
  if (m) {
    const index = Number(m[1]) - 1;
    const f = problem.followups[index];
    if (!f) throw new Error(`${problem.meta.id} has no follow-up ${m[1]}`);
    if (f.type !== 'discussion') throw new Error(`Follow-up ${m[1]} (${f.dir}) is not a discussion follow-up; code follow-ups are graded by their testbench`);
    const answerPath = join(sessionDir, followupDirName(index), 'answer.md');
    if (!existsSync(answerPath)) throw new Error(`No saved answer at ${answerPath}`);
    return judge.discussion({ sessionDir, problem, followupIndex: index, answer: readFileSync(answerPath, 'utf8') });
  }

  throw new Error(`Unknown stage "${stage}". Use whiteboard, review, or followup-<n>.`);
}
