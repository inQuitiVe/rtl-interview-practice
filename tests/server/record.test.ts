import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Mock } from 'vitest';
import type { SimResult, WhiteboardJudgeResult } from '../../shared/types.ts';
import { loadSettings } from '../../server/config.ts';
import { ClaudeError } from '../../server/judge/claude.ts';
import type { Judge } from '../../server/judge/judges.ts';
import { loadProblem } from '../../server/problems/bank.ts';
import { NotFoundError, createEngine, type Engine, type EngineDeps } from '../../server/sessions/engine.ts';
import { buildRecord, runResultFromLog } from '../../server/sessions/record.ts';
import { loadState } from '../../server/sessions/store.ts';

const problem = loadProblem('tests/fixtures/problems', 'mini');
const PNG = readFileSync('tests/fixtures/halves.png').toString('base64');
const wbInput = { pngBase64: PNG, scene: { elements: [] }, ports: 'PORTS', tradeoffs: 'TRADEOFFS' };
const ALL = { missing: [], satisfied: ['A', 'B', 'P'], observations: 'obs' };
const MISSING_A = { missing: ['A'], satisfied: ['B', 'P'], observations: 'obs' };
const HINT_A0 = 'MINI-HINT-A0 How do you know when three cycles have passed?';

let eng: Engine;
let id: string;
let sessionsDir: string;
/** Whiteboard verdicts, one per round; the judge writes each like the real one does. */
let verdicts: (WhiteboardJudgeResult | Error)[];
let simulate: Mock<EngineDeps['simulate']>;
let selfGraded: boolean;
const dir = () => join(sessionsDir, id);
const fail: SimResult = { status: 'fail', tests: [{ name: 't', passed: false }], log: 'TEST t FAIL\nDONE\n' };
const pass = (o: { workDir: string }): SimResult => {
  writeFileSync(join(o.workDir, 'wave.vcd'), '$date');
  return { status: 'pass', tests: [{ name: 't', passed: true }], log: 'TEST t PASS\nDONE\n', vcdPath: join(o.workDir, 'wave.vcd') };
};

beforeEach(async () => {
  sessionsDir = mkdtempSync(join(tmpdir(), 'record-sessions-'));
  verdicts = [];
  selfGraded = false;
  const judge: Judge = {
    whiteboard: async (i) => {
      const v = verdicts.shift() ?? ALL;
      if (v instanceof Error) throw v;
      writeFileSync(join(i.sessionDir, `ai-whiteboard-r${i.round}.json`), JSON.stringify(v));
      return v;
    },
    codeReview: async () => ({ score: 4, comments: 'c', met: [], unmet: [] }),
    discussion: async () => ({ score: 3, feedback: 'f', met: [], unmet: [] }),
  };
  simulate = vi.fn<EngineDeps['simulate']>(async (o) => pass(o));
  eng = createEngine({ settings: { ...loadSettings(), sessionsDir }, problems: [problem], judge, selfGraded: () => selfGraded, simulate, lint: async () => [], now: () => Date.now() });
  ({ id } = (await eng.start('mini')).state);
});

const round = (n: number, outcome: unknown) => ({ round: n, image: `whiteboard-r${n}.png`, ports: 'PORTS', tradeoffs: 'TRADEOFFS', outcome });

describe('session record: whiteboard', () => {
  it('lists graded rounds with their fields and the hints each one showed', async () => {
    verdicts = [MISSING_A, ALL];
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitWhiteboard(id, wbInput);
    expect(eng.record(id).whiteboard).toEqual([round(1, { kind: 'hints', hints: [HINT_A0], appealed: false }), round(2, { kind: 'passed' })]);
  });

  it('reveals the points after round 3', async () => {
    verdicts = [MISSING_A, MISSING_A, MISSING_A];
    for (let r = 0; r < 3; r++) await eng.submitWhiteboard(id, wbInput);
    const wb = eng.record(id).whiteboard;
    expect(wb[1].outcome).toEqual({ kind: 'hints', hints: ['MINI-HINT-A1 What compares the count against the target?'], appealed: false });
    expect(wb[2].outcome).toEqual({ kind: 'revealed', points: ['The counter stops at exactly three cycles after start'] });
  });

  it('shows the questions of a self-checked round, and a round being checked', async () => {
    selfGraded = true;
    await eng.submitWhiteboard(id, wbInput);
    expect(eng.record(id).whiteboard).toEqual([round(1, { kind: 'checking' })]);
    await eng.revise(id, 1);
    const asked = { kind: 'hints', hints: [HINT_A0, 'MINI-HINT-B0 What happens to done on the cycle after it rises?'], appealed: false };
    expect(eng.record(id).whiteboard).toEqual([round(1, asked)]);
    await eng.submitWhiteboard(id, wbInput);
    writeFileSync(join(dir(), 'ai-whiteboard-r1.json'), JSON.stringify(ALL)); // as `npm run judge` would
    await eng.showPoints(id, 2);
    expect(eng.record(id).whiteboard).toEqual([round(1, asked), round(2, { kind: 'checking' })]);
    await eng.finishCheck(id, { phase: 'whiteboard', round: 2, met: ['B'] });
    expect(eng.record(id).whiteboard[1].outcome).toEqual({ kind: 'revealed', points: ['The counter stops at exactly three cycles after start'] });
  });

  it('reports unknown when the questions of a self-checked round are missing or malformed', async () => {
    selfGraded = true;
    await eng.submitWhiteboard(id, wbInput);
    await eng.revise(id, 1);
    await eng.submitWhiteboard(id, wbInput);
    const file = join(dir(), 'self-check-r1.json');
    for (const text of ['{', 'null', '{"questions":"Q"}']) {
      writeFileSync(file, text);
      expect(eng.record(id).whiteboard[0].outcome).toEqual({ kind: 'unknown' });
    }
    rmSync(file);
    expect(eng.record(id).whiteboard[0].outcome).toEqual({ kind: 'unknown' });
  });

  it('marks the round that was appealed', async () => {
    verdicts = [{ missing: ['B'], satisfied: ['A', 'P'], observations: '' }];
    await eng.submitWhiteboard(id, wbInput);
    await eng.appeal(id);
    expect(eng.record(id).whiteboard[0].outcome).toEqual({
      kind: 'hints', hints: ['MINI-HINT-B0 What happens to done on the cycle after it rises?'], appealed: true,
    });
  });

  it('skips a round whose grading failed', async () => {
    verdicts = [MISSING_A, new ClaudeError('timeout', 'x')];
    await eng.submitWhiteboard(id, wbInput);
    await expect(eng.submitWhiteboard(id, wbInput)).rejects.toBeInstanceOf(ClaudeError);
    expect(existsSync(join(dir(), 'whiteboard-r2.png'))).toBe(true);
    expect(eng.record(id).whiteboard).toHaveLength(1);
  });

  it('reports unknown when the AI result of a failed round is missing', async () => {
    verdicts = [MISSING_A, ALL];
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitWhiteboard(id, wbInput);
    rmSync(join(dir(), 'ai-whiteboard-r1.json'));
    rmSync(join(dir(), 'ai-whiteboard-r2.json'));
    expect(eng.record(id).whiteboard.map((w) => w.outcome)).toEqual([{ kind: 'unknown' }, { kind: 'passed' }]);
  });

  it('drops hint texts the rubric no longer has', async () => {
    verdicts = [MISSING_A, ALL];
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitWhiteboard(id, wbInput);
    const changed = { ...problem, rubric: { ...problem.rubric, whiteboard: problem.rubric.whiteboard.map((p) => (p.id === 'A' ? { ...p, hints: [] } : p)) } };
    expect(buildRecord(dir(), loadState(dir()), changed).whiteboard[0].outcome).toEqual({ kind: 'hints', hints: [], appealed: false });
  });

  it('a failed round stays failed when the rubric later dropped its point', async () => {
    verdicts = [MISSING_A, ALL];
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitWhiteboard(id, wbInput);
    const changed = { ...problem, rubric: { ...problem.rubric, whiteboard: problem.rubric.whiteboard.filter((p) => p.id !== 'A') } };
    expect(buildRecord(dir(), loadState(dir()), changed).whiteboard.map((w) => w.outcome)).toEqual([
      { kind: 'hints', hints: [], appealed: false }, { kind: 'passed' },
    ]);
  });

  it('a point added to the rubric later shows no hint the user never saw', async () => {
    verdicts = [MISSING_A, ALL];
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitWhiteboard(id, wbInput);
    const added = { id: 'Z', level: 'must' as const, point: 'NEW-POINT', hints: ['NEW-HINT-0', 'NEW-HINT-1'] };
    const changed = { ...problem, rubric: { ...problem.rubric, whiteboard: [...problem.rubric.whiteboard, added] } };
    expect(buildRecord(dir(), loadState(dir()), changed).whiteboard.map((w) => w.outcome)).toEqual([
      { kind: 'hints', hints: [HINT_A0], appealed: false }, { kind: 'passed' },
    ]);
  });

  it('the revealed points are the ones shown, whatever the rubric says now', async () => {
    verdicts = [MISSING_A, MISSING_A, MISSING_A];
    for (let r = 0; r < 3; r++) await eng.submitWhiteboard(id, wbInput);
    const changed = { ...problem, rubric: { ...problem.rubric, whiteboard: problem.rubric.whiteboard.map((p) => (p.id === 'A' ? { ...p, point: 'REWORDED' } : p)) } };
    expect(buildRecord(dir(), loadState(dir()), changed).whiteboard[2].outcome).toEqual({ kind: 'revealed', points: ['The counter stops at exactly three cycles after start'] });
  });
});

describe('session record: runs and follow-ups', () => {
  it('lists RTL runs with code, result, log and waveform, and saves new results', async () => {
    await eng.submitWhiteboard(id, wbInput);
    simulate.mockResolvedValueOnce(fail);
    await eng.submitRtl(id, 'BAD');
    await eng.submitRtl(id, 'GOOD');
    const rtl = eng.record(id).rtl;
    expect(rtl[0]).toEqual({ attempt: 1, file: 'rtl-attempt-1.sv', code: 'BAD', result: { status: 'fail', passed: 0, total: 1 }, log: 'sim-attempt-1.log' });
    expect(rtl[1]).toMatchObject({ attempt: 2, code: 'GOOD', result: { status: 'pass', passed: 1, total: 1 }, vcd: 'sim-attempt-2.vcd' });
    expect(existsSync(join(dir(), 'sim-attempt-2.json'))).toBe(true);
  });

  it('reads the result of an older run from its log; the passing run is always a pass', async () => {
    await eng.submitWhiteboard(id, wbInput);
    simulate.mockResolvedValueOnce(fail);
    await eng.submitRtl(id, 'BAD');
    await eng.submitRtl(id, 'GOOD');
    rmSync(join(dir(), 'sim-attempt-1.json'));
    writeFileSync(join(dir(), 'sim-attempt-1.log'), 'TEST t FAIL cycle=4\nDONE\n');
    rmSync(join(dir(), 'sim-attempt-2.json'));
    writeFileSync(join(dir(), 'sim-attempt-2.log'), '');
    const rtl = eng.record(id).rtl;
    expect(rtl[0].result).toEqual({ status: 'fail', passed: 0, total: 1 });
    expect(rtl[1].result?.status).toBe('pass');
  });

  it('takes a saved result without reading the log', async () => {
    await eng.submitWhiteboard(id, wbInput);
    simulate.mockResolvedValueOnce(fail);
    await eng.submitRtl(id, 'BAD');
    // A log that cannot be read as a file: the saved result must not depend on reading it.
    rmSync(join(dir(), 'sim-attempt-1.log'));
    mkdirSync(join(dir(), 'sim-attempt-1.log'));
    expect(eng.record(id).rtl[0]).toMatchObject({ result: { status: 'fail', passed: 0, total: 1 }, log: 'sim-attempt-1.log' });
  });

  it('degrades missing files', async () => {
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitRtl(id, 'GOOD');
    for (const f of ['whiteboard-r1.fields.json', 'whiteboard-r1.png', 'rtl-attempt-1.sv']) rmSync(join(dir(), f));
    const r = eng.record(id);
    expect(r.whiteboard[0]).toEqual({ round: 1, ports: '', tradeoffs: '', outcome: { kind: 'passed' } });
    expect(r.rtl[0].code).toBeUndefined();
  });

  it('leaves out follow-ups not reached yet', async () => {
    await eng.submitWhiteboard(id, wbInput);
    expect(eng.record(id).followups).toEqual([]);
    await eng.submitRtl(id, 'GOOD');
    await eng.runReview(id);
    expect(eng.record(id).followups).toEqual([{ index: 0, type: 'code', runs: [] }]);
    await eng.submitFollowup(id, 0, { code: 'GOOD2', notes: 'my notes' });
    await eng.submitFollowup(id, 1, { answer: 'my answer' });
    expect(eng.record(id).followups).toMatchObject([
      { index: 0, type: 'code', notes: 'my notes', runs: [{ attempt: 1, file: 'followup-01/rtl-attempt-1.sv', code: 'GOOD2', log: 'followup-01/sim-attempt-1.log' }] },
      { index: 1, type: 'discussion', answer: 'my answer' },
    ]);
  });

  it('gives the question of a follow-up once it is answered', async () => {
    await eng.submitWhiteboard(id, wbInput);
    await eng.submitRtl(id, 'GOOD');
    await eng.runReview(id);
    expect(eng.record(id).followups[0]).not.toHaveProperty('question');
    await eng.submitFollowup(id, 0, { code: 'GOOD2' });
    await eng.submitFollowup(id, 1, { answer: 'my answer' });
    const [code, talk] = eng.record(id).followups;
    expect(code).toMatchObject({ question: { title: 'Count to five', prompt: problem.followups[0].prompt } });
    expect(talk).toMatchObject({ question: { title: problem.followups[1].title, prompt: problem.followups[1].prompt } });
    expect(problem.followups[1].prompt).toContain('MINI-FOLLOWUP-TALK-PROMPT');
  });

  it('unknown session is NotFoundError', () => expect(() => eng.record('nope')).toThrow(NotFoundError));
});

describe('runResultFromLog', () => {
  it.each([
    ['TEST a PASS\nTEST b PASS\nDONE\n', { status: 'pass', passed: 2, total: 2 }],
    ['TEST a PASS\nTEST b FAIL cycle=3\nDONE\n', { status: 'fail', passed: 1, total: 2 }],
    ['TEST a PASS\n\nSimulation timed out after 5000 ms.', { status: 'timeout', passed: 1, total: 1 }],
    ['%Error: rtl/0_x.sv:3:1: syntax error', { status: 'compile_error', passed: 0, total: 0 }],
    ['Could not start verilator: spawn ENOENT\n', { status: 'compile_error', passed: 0, total: 0 }],
    ['Build timed out.\n', { status: 'compile_error', passed: 0, total: 0 }],
    ['', undefined],
  ])('%j', (log, expected) => expect(runResultFromLog(log)).toEqual(expected));
});
