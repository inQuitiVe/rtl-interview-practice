import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Mock } from 'vitest';
import type { Problem } from '../../shared/types.ts';
import { loadSettings } from '../../server/config.ts';
import { loadProblem } from '../../server/problems/bank.ts';
import { ClaudeError } from '../../server/judge/claude.ts';
import type { Judge } from '../../server/judge/judges.ts';
import { PhaseError, createEngine, type Engine } from '../../server/sessions/engine.ts';

const problem = loadProblem('tests/fixtures/problems', 'mini');
const PNG = readFileSync('tests/fixtures/halves.png').toString('base64');
const wbInput = { pngBase64: PNG, scene: { elements: [] }, ports: 'PORTS', tradeoffs: 'TRADEOFFS' };
const { whiteboard: W, code_review: C } = problem.rubric;
const TALK = problem.followups[1].points;
const q = (n: 0 | 1) => W.filter((p) => p.level === 'must').map((p) => p.hints[n]);
const allPoints = [...W, ...C, ...TALK].map((p) => p.point);

let eng: Engine;
let id: string;
let sessionsDir: string;
let clock: number;
let selfGraded: boolean;
let judge: { whiteboard: Mock<Judge['whiteboard']>; codeReview: Mock<Judge['codeReview']>; discussion: Mock<Judge['discussion']> };
const dirOf = (sid: string) => join(sessionsDir, sid);
const makeEngine = (p: Problem = problem) =>
  createEngine({
    settings: { ...loadSettings(), sessionsDir }, problems: [p], judge, selfGraded: () => selfGraded,
    simulate: async () => ({ status: 'pass', tests: [{ name: 't', passed: true }], log: 'ok' }), lint: async () => [], now: () => clock,
  });
/** The page is open for `ms`: heartbeats every 30 s, as the session page sends them. */
const openFor = (ms: number) => {
  for (let left = ms; left > 0; left -= 30_000) {
    clock += Math.min(30_000, left);
    eng.heartbeat(id);
  }
};
const submit = () => eng.submitWhiteboard(id, wbInput);
const passCheck = async () => {
  await submit();
  await eng.showPoints(id, 1);
  return eng.finishCheck(id, { phase: 'whiteboard', round: 1, met: ['A', 'B', 'P'] });
};

beforeEach(async () => {
  sessionsDir = mkdtempSync(join(tmpdir(), 'self-check-sessions-'));
  clock = Date.parse('2026-12-07T10:00:00Z');
  selfGraded = true;
  const noAi = async (): Promise<never> => { throw new Error('the AI was called'); };
  judge = { whiteboard: vi.fn<Judge['whiteboard']>(noAi), codeReview: vi.fn<Judge['codeReview']>(noAi), discussion: vi.fn<Judge['discussion']>(noAi) };
  eng = makeEngine();
  ({ id } = (await eng.start('mini')).state);
});

it('a whole session runs without an AI', async () => {
  expect(eng.view(id).selfGraded).toBe(true);
  let v = await submit();
  expect(v.state.phase).toBe('whiteboard');
  expect(v.check).toEqual({ step: 'questions', questions: q(0) });
  v = await eng.showPoints(id, 1);
  expect(v.check).toEqual({ step: 'points', points: W.map(({ id, level, point }) => ({ id, level, point })) });
  v = await eng.finishCheck(id, { phase: 'whiteboard', round: 1, met: ['A', 'B', 'P'] });
  expect(v.check).toBeUndefined();
  expect(v.state).toMatchObject({ phase: 'rtl', whiteboard: { round: 1, passed: true, selfChecked: true } });

  await eng.submitRtl(id, 'GOOD');
  v = await eng.runReview(id);
  expect(v.state.phase).toBe('review');
  expect(v.check).toEqual({ step: 'points', points: [{ id: 'nonblocking', point: C[0].point }] });
  v = await eng.finishCheck(id, { phase: 'review', met: ['nonblocking'] });
  expect(v.state.review).toEqual({ score: 5, comments: '', met: ['nonblocking'], unmet: [], selfChecked: true, missed: [] });

  await eng.submitFollowup(id, 0, { code: 'GOOD2' });
  v = (await eng.submitFollowup(id, 1, { answer: 'my answer' })).view;
  expect(v.state.phase).toBe('followup-1');
  expect(v.check).toEqual({ step: 'points', points: TALK.map(({ id, point }) => ({ id, point })), answer: 'my answer' });
  v = await eng.finishCheck(id, { phase: 'followup-1', met: ['param'] });
  expect(v.state.phase).toBe('done');
  expect(v.state.followups[1]).toMatchObject({ attempts: 1, passed: true, score: 3, selfChecked: true, missed: [TALK[1].point], referencePoints: TALK.map((p) => p.point) });
  expect(v.scores).toEqual({ whiteboard: 5, rtl: 5, review: 5, followups: [5, 3] });
  expect(v.result?.standing).toBe('gold');
});

it('revising asks the second questions next, and round 3 opens at the points', async () => {
  await submit();
  let v = await eng.revise(id, 1);
  expect(v.check).toBeUndefined();
  expect(v.state).toMatchObject({ phase: 'whiteboard', whiteboard: { round: 1, passed: false } });
  expect(v.state.whiteboard.visibleHints.map((h) => h.text)).toEqual(q(0));
  expect(JSON.parse(readFileSync(join(dirOf(id), 'self-check-r1.json'), 'utf8'))).toEqual({ questions: q(0) });
  v = await submit();
  expect(v.check).toEqual({ step: 'questions', questions: q(1) });
  await eng.revise(id, 2);
  v = await submit();
  expect(v.check?.step).toBe('points');
  expect(existsSync(join(dirOf(id), 'self-check-r3.json'))).toBe(false);
  v = await eng.finishCheck(id, { phase: 'whiteboard', round: 3, met: ['A', 'B', 'P'] });
  expect(v.scores.whiteboard).toBe(3);
});

it('an unticked must point moves on as completed with hints', async () => {
  await submit();
  await eng.showPoints(id, 1);
  const v = await eng.finishCheck(id, { phase: 'whiteboard', round: 1, met: ['B', 'P'] });
  expect(v.state).toMatchObject({ phase: 'rtl', whiteboard: { passed: false, completedWithHints: true, revealedPoints: [W[0].point] } });
  expect(v.scores.whiteboard).toBe(1);
  expect(eng.listSessions()[0].flags).toEqual(['completed-with-hints']);
});

it('no point text leaves the server before the points step', async () => {
  const sent = () => JSON.stringify([eng.view(id), eng.record(id), eng.latestWhiteboard(id)]);
  const hidden = () => allPoints.forEach((p) => expect(sent()).not.toContain(p));
  hidden();
  await submit();
  hidden();
  await eng.revise(id, 1);
  hidden();
});

it('no review or discussion point text leaves the server before its check', async () => {
  const sent = () => JSON.stringify([eng.view(id), eng.record(id), eng.latestWhiteboard(id)]);
  const hidden = (points: { point: string }[]) => points.forEach((p) => expect(sent()).not.toContain(p.point));
  await passCheck();
  hidden([...C, ...TALK]); // the whiteboard is finished
  await eng.submitRtl(id, 'GOOD');
  hidden([...C, ...TALK]); // the review is not run yet
  await eng.runReview(id);
  hidden(TALK);
  await eng.finishCheck(id, { phase: 'review', met: [] });
  await eng.submitFollowup(id, 0, { code: 'GOOD2' });
  expect(eng.view(id).state.phase).toBe('followup-1');
  hidden(TALK); // the discussion is not answered yet
});

it('refuses a request that does not match the open check', async () => {
  const refused = async (p: Promise<unknown>) => expect(p).rejects.toBeInstanceOf(PhaseError);
  const finish = (i: Parameters<Engine['finishCheck']>[1]) => eng.finishCheck(id, i);
  await refused(eng.showPoints(id, 1)); // none is open
  await refused(finish({ phase: 'whiteboard', round: 1, met: [] }));
  await submit();
  await refused(submit());
  await refused(eng.appeal(id));
  await refused(finish({ phase: 'whiteboard', round: 1, met: ['A'] })); // still at the questions
  await eng.revise(id, 1);
  await submit();
  await refused(eng.showPoints(id, 1)); // a tab left on round 1
  await refused(eng.revise(id, 1));
  await eng.showPoints(id, 2);
  await refused(eng.revise(id, 2)); // the points were shown
  await refused(finish({ phase: 'whiteboard', round: 1, met: [] }));
  await refused(finish({ phase: 'whiteboard', met: [] })); // the round is required
  await refused(finish({ phase: 'review', met: [] }));
  await finish({ phase: 'whiteboard', round: 2, met: ['A', 'B'] });
  await eng.submitRtl(id, 'GOOD');
  await eng.runReview(id);
  await refused(eng.runReview(id));
  await finish({ phase: 'review', met: [] });
  await eng.submitFollowup(id, 0, { code: 'GOOD2' });
  await eng.submitFollowup(id, 1, { answer: 'a' });
  await refused(finish({ phase: 'review', met: ['nonblocking'] })); // a tab left on the review
  await refused(eng.submitFollowup(id, 1, { answer: 'b' }));
  expect(eng.view(id).state.phase).toBe('followup-1');
});

it('an open check outlives a change of grader', async () => {
  await submit();
  selfGraded = false;
  await eng.showPoints(id, 1);
  const v = await eng.finishCheck(id, { phase: 'whiteboard', round: 1, met: ['A', 'B'] });
  expect(v).toMatchObject({ selfGraded: false, state: { phase: 'rtl', whiteboard: { selfChecked: true } } });
});

it('rounds count across graders, and only an AI round can be appealed', async () => {
  const failA = { missing: ['A'], satisfied: ['B', 'P'], observations: 'obs' };
  await submit();
  await eng.revise(id, 1);
  selfGraded = false;
  await expect(eng.appeal(id)).rejects.toBeInstanceOf(PhaseError); // no AI graded round 1
  judge.whiteboard.mockResolvedValueOnce(failA);
  let v = await submit();
  expect(v.state.whiteboard).toMatchObject({ round: 2, visibleHints: [{ pointId: 'A', text: q(1)[0] }] });
  expect(v.state.whiteboard.selfChecked).toBeUndefined();
  selfGraded = true;
  await expect(eng.appeal(id)).rejects.toBeInstanceOf(PhaseError); // the self-check is chosen
  selfGraded = false;
  v = await eng.appeal(id);
  expect(v.state.whiteboard.appealed).toBe(true);
});

it('after a failed AI call the same round can be self-checked', async () => {
  selfGraded = false;
  judge.whiteboard.mockRejectedValueOnce(new ClaudeError('timeout', 'timeout'));
  await expect(submit()).rejects.toMatchObject({ kind: 'timeout' });
  selfGraded = true;
  expect((await submit()).state.whiteboard.round).toBe(1);
});

it('the clock stands still while a check is open', async () => {
  openFor(60_000);
  await submit();
  openFor(600_000);
  expect(eng.view(id).times).toMatchObject({ pausedForAi: true, byPhase: { whiteboard: { activeMs: 60_000, aiWaitMs: 600_000 } } });
  await eng.revise(id, 1);
  openFor(60_000);
  expect(eng.view(id).times).toMatchObject({ pausedForAi: false, byPhase: { whiteboard: { activeMs: 120_000, aiWaitMs: 600_000 } } });
});

it('time away during a check is not counted', async () => {
  await submit();
  clock += 3_600_000;
  expect(eng.heartbeat(id)).toEqual({ away: true });
  expect(eng.view(id).times.byPhase.whiteboard).toEqual({ activeMs: 0, aiWaitMs: 0 });
});

it('an AI session stores nothing new, so a session folder from before this mode reads the same', async () => {
  selfGraded = false;
  judge.whiteboard.mockResolvedValueOnce({ missing: ['A'], satisfied: ['B', 'P'], observations: 'obs' });
  const v = await submit();
  expect(v.check).toBeUndefined();
  expect(readFileSync(join(dirOf(id), 'state.json'), 'utf8')).not.toMatch(/selfCheck/);
  expect(existsSync(join(dirOf(id), 'self-check-r1.json'))).toBe(false);
});

it('an open check survives a restart', async () => {
  await passCheck();
  await eng.submitRtl(id, 'GOOD');
  await eng.runReview(id);
  await eng.finishCheck(id, { phase: 'review', met: [] });
  await eng.submitFollowup(id, 0, { code: 'GOOD2' });
  await eng.submitFollowup(id, 1, { answer: 'my answer' });
  const before = eng.view(id).check;
  eng = makeEngine(); // the same sessions folder
  expect(eng.view(id).check).toEqual(before);
  expect(before).toMatchObject({ step: 'points', answer: 'my answer' });
});

it('a refused submission leaves the session folder as it was', async () => {
  /** Every file but presence.json: any request is a sign of life. */
  const files = () => readdirSync(dirOf(id), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name !== 'presence.json')
    .map((f) => [f.name, readFileSync(join(f.parentPath, f.name), 'base64')]);
  const unchanged = async (act: () => Promise<unknown>) => {
    const before = files();
    clock += 1000;
    await expect(act()).rejects.toBeInstanceOf(PhaseError);
    expect(files()).toEqual(before);
  };
  const second = { pngBase64: Buffer.from('other').toString('base64'), scene: null, ports: 'P2', tradeoffs: 'T2' };
  await submit();
  await unchanged(() => eng.submitWhiteboard(id, second));
  await unchanged(() => eng.revise(id, 2));
  await eng.showPoints(id, 1);
  await unchanged(() => eng.submitWhiteboard(id, second));
  await unchanged(() => eng.finishCheck(id, { phase: 'whiteboard', round: 2, met: ['A', 'B', 'P'] }));
  await eng.finishCheck(id, { phase: 'whiteboard', round: 1, met: ['A', 'B', 'P'] });
  await eng.submitRtl(id, 'GOOD');
  await eng.runReview(id);
  await eng.finishCheck(id, { phase: 'review', met: [] });
  await eng.submitFollowup(id, 0, { code: 'GOOD2' });
  await eng.submitFollowup(id, 1, { answer: 'my answer' });
  await unchanged(() => eng.submitFollowup(id, 1, { answer: 'another', notes: 'n' }));
});

it('an unknown or repeated id never raises a score', async () => {
  await passCheck();
  await eng.submitRtl(id, 'GOOD');
  await eng.runReview(id);
  let v = await eng.finishCheck(id, { phase: 'review', met: ['param', 'zzz'] });
  expect(v.state.review).toMatchObject({ score: 1, met: [], unmet: ['nonblocking'], missed: [C[0].point] });
  await eng.submitFollowup(id, 0, { code: 'GOOD2' });
  await eng.submitFollowup(id, 1, { answer: 'a' });
  v = await eng.finishCheck(id, { phase: 'followup-1', met: ['width', 'width', 'zzz'] });
  expect(v.state.followups[1]).toMatchObject({ score: 3, missed: [TALK[0].point] });
});

it('lists the must points before the plus points, each group in rubric order', async () => {
  const [a, b, p] = W;
  eng = makeEngine({ ...problem, rubric: { ...problem.rubric, whiteboard: [p, b, a] } });
  await submit();
  const { check } = await eng.showPoints(id, 1);
  expect(check).toMatchObject({ points: [{ id: 'B' }, { id: 'A' }, { id: 'P' }] });
});
