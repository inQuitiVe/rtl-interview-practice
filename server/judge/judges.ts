import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CodeReviewResult, DiscussionResult, GraderChoice, Problem, Settings, WhiteboardJudgeResult } from '../../shared/types.ts';
import { callClaude, type ClaudeCallOptions } from './claude.ts';
import { callCodex } from './codex.ts';
import { codeReviewSchema, discussionSchema, whiteboardSchema } from './schemas.ts';

export interface Judge {
  whiteboard(i: { sessionDir: string; round: number; problem: Problem; ports: string; tradeoffs: string; sceneText: string; pngPath: string }): Promise<WhiteboardJudgeResult>;
  codeReview(i: { sessionDir: string; problem: Problem; rtlCode: string; lintWarnings: string[] }): Promise<CodeReviewResult>;
  discussion(i: { sessionDir: string; problem: Problem; followupIndex: number; answer: string }): Promise<DiscussionResult>;
}

/** Session sub-folder of a follow-up: index 0 -> "followup-01". */
export const followupDirName = (index: number): string => `followup-${String(index + 1).padStart(2, '0')}`;

const systemPrompt = (name: 'whiteboard' | 'code-review' | 'discussion'): string =>
  readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8');

const block = (tag: string, body: string): string => `<${tag}>\n${body.trim() || '(empty)'}\n</${tag}>`;

function writeResult(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

/** One AI call on the given grader: `claude -p` or `codex exec`, same options, same errors. No AI: none. */
export function callModel<T>(o: ClaudeCallOptions, s: Settings, choice: GraderChoice): Promise<{ data: T; durationMs: number }> {
  // The engine opens a self-check instead of calling a judge; `npm run judge` gets here and has to say why it cannot grade.
  if (choice.provider === 'self') throw new Error('No AI grader is chosen');
  return choice.provider === 'codex' ? callCodex<T>(o, s, choice.model) : callClaude<T>(o, { ...s, model: choice.model });
}

/**
 * Judges backed by the grader chosen in the top bar, read afresh at every call. Each call runs in
 * its own temp dir rather than the session dir: same answer, a fraction of the tokens
 * (docs/notes/toolchain-findings.md).
 */
export function createJudge(s: Settings, grader: () => GraderChoice): Judge {
  const call = <T>(o: ClaudeCallOptions) => callModel<T>(o, s, grader());
  return {
    async whiteboard(i) {
      const points = i.problem.rubric.whiteboard.map((w) => `- ${w.id} (${w.level}): ${w.point}`).join('\n');
      const userPrompt = [
        'The image above is the candidate\'s whiteboard diagram.',
        block('problem', i.problem.statement),
        block('rubric_points', `Classify every point id below as satisfied or missing.\n${points}`),
        block('ports', i.ports),
        block('tradeoffs', i.tradeoffs),
        block('diagram_text', i.sceneText),
      ].join('\n\n');
      const { data } = await call<WhiteboardJudgeResult>(
        { stage: 'whiteboard', systemPrompt: systemPrompt('whiteboard'), userPrompt, schema: whiteboardSchema, imagePaths: [i.pngPath] },
      );
      writeResult(join(i.sessionDir, `ai-whiteboard-r${i.round}.json`), data);
      return data;
    },

    async codeReview(i) {
      const points = i.problem.rubric.code_review.map((c) => `- ${c.id}: ${c.point}`).join('\n');
      const userPrompt = [
        block('problem', i.problem.statement),
        block('review_points', points),
        block('lint_warnings', i.lintWarnings.length ? i.lintWarnings.join('\n') : '(none)'),
        block('rtl', i.rtlCode),
      ].join('\n\n');
      const { data } = await call<CodeReviewResult>(
        { stage: 'code-review', systemPrompt: systemPrompt('code-review'), userPrompt, schema: codeReviewSchema },
      );
      writeResult(join(i.sessionDir, 'ai-code-review.json'), data);
      return data;
    },

    async discussion(i) {
      const f = i.problem.followups[i.followupIndex];
      if (!f || f.type !== 'discussion') throw new Error(`${i.problem.meta.id}: follow-up ${i.followupIndex + 1} is not a discussion follow-up`);
      const userPrompt = [
        block('problem', i.problem.statement),
        block('follow_up_question', f.prompt),
        block('reference_points', f.points.map((p) => `- ${p.id}: ${p.point}`).join('\n')),
        block('candidate_answer', i.answer),
      ].join('\n\n');
      const { data } = await call<DiscussionResult>(
        { stage: 'discussion', systemPrompt: systemPrompt('discussion'), userPrompt, schema: discussionSchema },
      );
      writeResult(join(i.sessionDir, followupDirName(i.followupIndex), 'ai-discussion.json'), data);
      return data;
    },
  };
}
