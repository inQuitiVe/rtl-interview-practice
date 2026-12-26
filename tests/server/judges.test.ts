import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSettings } from '../../server/config.ts';
import { loadProblem } from '../../server/problems/bank.ts';
import type { GraderChoice } from '../../shared/types.ts';
import { createJudge } from '../../server/judge/judges.ts';

const argvOut = join(mkdtempSync(join(tmpdir(), 'judge-argv-')), 'argv.json');
const s = { ...loadSettings(), claudeCommand: 'tests/fixtures/fake-claude.mjs', codexCommand: 'tests/fixtures/fake-codex.mjs', claudeTimeoutMs: 5000, logsDir: mkdtempSync(join(tmpdir(), 'judge-logs-')) };
const SONNET: GraderChoice = { provider: 'claude', model: 'sonnet' };
const claudeJudge = () => createJudge(s, () => SONNET);
let dir: string;
const saved = { ...process.env };
const env = (vars: Record<string, string>) => (process.env = { ...saved, FAKE_ARGV_OUT: argvOut, ...vars });
const readArgv = (): string[] => JSON.parse(readFileSync(argvOut, 'utf8')).argv;
const argAfter = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'session-'));
});
afterEach(() => {
  process.env = { ...saved };
});

describe('claude judge', () => {
  it('whiteboard prompt has the rubric but no hints, and writes the round file', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"missing":[],"satisfied":["full-empty"],"observations":"ok"}' });
    const p = loadProblem('tests/fixtures/problems', 'mini');
    copyFileSync('tests/fixtures/halves.png', join(dir, 'whiteboard-r2.png'));
    const r = await claudeJudge().whiteboard({ sessionDir: dir, round: 2, problem: p, ports: 'PORTS', tradeoffs: 'TRADE', sceneText: 'A -> B', pngPath: join(dir, 'whiteboard-r2.png') });
    expect(r).toEqual({ missing: [], satisfied: ['full-empty'], observations: 'ok' });
    const argv = readArgv();
    const prompt = argv.join(' ');
    p.rubric.whiteboard.forEach((w) => {
      expect(prompt).toContain(w.id);
      expect(prompt).toContain(w.point);
      w.hints.forEach((h) => expect(prompt).not.toContain(h));
    });
    ['PORTS', 'TRADE', 'A -> B', p.statement].forEach((x) => expect(prompt).toContain(x));
    expect(argAfter(argv, '--tools')).toBe('Read');
    expect(argAfter(argv, '--system-prompt')).toMatch(/whiteboard/i);
    expect(JSON.parse(readFileSync(join(dir, 'ai-whiteboard-r2.json'), 'utf8'))).toEqual(r);
  });

  it('code review sends lint warnings and never the reference', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"score":4,"comments":"c","met":[],"unmet":[]}' });
    const p = loadProblem('tests/fixtures/problems', 'mini');
    await claudeJudge().codeReview({ sessionDir: dir, problem: p, rtlCode: 'module dummy; endmodule', lintWarnings: ['%Warning-WIDTH: x'] });
    const argv = readArgv();
    const prompt = argv.join(' ');
    expect(prompt).toContain('%Warning-WIDTH');
    expect(prompt).toContain('module dummy; endmodule');
    p.rubric.code_review.forEach((c) => expect(prompt).toContain(c.point));
    expect(prompt).not.toContain(readFileSync(join(p.dir, 'ref/dummy.sv'), 'utf8'));
    expect(argAfter(argv, '--tools')).toBe('');
    expect(existsSync(join(dir, 'ai-code-review.json'))).toBe(true);
  });

  it('code review rejects a score outside 1-5', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"score":7,"comments":"c","met":[],"unmet":[]}' });
    const p = loadProblem('tests/fixtures/problems', 'mini');
    await expect(claudeJudge().codeReview({ sessionDir: dir, problem: p, rtlCode: 'x', lintWarnings: [] })).rejects.toMatchObject({ kind: 'schema' });
    expect(existsSync(join(dir, 'ai-code-review.json'))).toBe(false);
  });

  it('discussion grades against the follow-up points and writes into its folder', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"score":3,"feedback":"f","met":["param"],"unmet":["width"]}' });
    const p = loadProblem('tests/fixtures/problems', 'mini');
    const r = await claudeJudge().discussion({ sessionDir: dir, problem: p, followupIndex: 1, answer: 'MY-ANSWER' });
    expect(r.score).toBe(3);
    const prompt = readArgv().join(' ');
    ['MINI-FOLLOWUP-TALK-PROMPT', 'MY-ANSWER', ...p.followups[1].points.map((x) => x.point)].forEach((x) => expect(prompt).toContain(x));
    expect(JSON.parse(readFileSync(join(dir, 'followup-02', 'ai-discussion.json'), 'utf8'))).toEqual(r);
  });
});

describe('grader choice', () => {
  const p = () => loadProblem('tests/fixtures/problems', 'mini');
  const review = (j: ReturnType<typeof createJudge>) => j.codeReview({ sessionDir: dir, problem: p(), rtlCode: 'MY-RTL', lintWarnings: [] });

  it('routes to codex when the choice is codex', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"score":4,"comments":"c","met":[],"unmet":[]}' });
    const r = await review(createJudge(s, () => ({ provider: 'codex', model: 'gpt-test-luna' })));
    expect(r.score).toBe(4);
    const argv = readArgv();
    expect(argv[0]).toBe('exec');
    expect(argAfter(argv, '-m')).toBe('gpt-test-luna');
    expect(argv.at(-1)).toContain('MY-RTL');
    expect(argAfter(argv, '-c')).toContain('developer_instructions=');
  });

  it('the codex whiteboard call attaches the diagram image', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"missing":[],"satisfied":[],"observations":"o"}' });
    copyFileSync('tests/fixtures/halves.png', join(dir, 'whiteboard-r1.png'));
    await createJudge(s, () => ({ provider: 'codex', model: 'gpt-test-luna' })).whiteboard({ sessionDir: dir, round: 1, problem: p(), ports: 'P', tradeoffs: 'T', sceneText: '', pngPath: join(dir, 'whiteboard-r1.png') });
    const argv = readArgv();
    expect(argAfter(argv, '-i').endsWith('whiteboard-r1.png')).toBe(true);
    expect(argv.at(-1)).not.toContain('Read the image file');
  });

  it('a claude choice passes its model', async () => {
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"score":4,"comments":"c","met":[],"unmet":[]}' });
    await review(createJudge({ ...s, model: 'sonnet' }, () => ({ provider: 'claude', model: 'haiku' })));
    expect(argAfter(readArgv(), '--model')).toBe('haiku');
  });

  it('refuses the call when no AI is chosen', async () => {
    await expect(review(createJudge(s, () => ({ provider: 'self', model: 'self-check' })))).rejects.toThrow('No AI grader is chosen');
    expect(existsSync(join(dir, 'ai-code-review.json'))).toBe(false);
  });

  it('reads the choice at each call', async () => {
    let choice: GraderChoice = { provider: 'claude', model: 'opus' };
    const j = createJudge(s, () => choice);
    env({ FAKE_MODE: 'ok', FAKE_DATA: '{"score":4,"comments":"c","met":[],"unmet":[]}' });
    await review(j);
    expect(readArgv()[0]).toBe('-p');
    choice = { provider: 'codex', model: 'gpt-test-terra' };
    await review(j);
    expect(readArgv()[0]).toBe('exec');
  });
});
