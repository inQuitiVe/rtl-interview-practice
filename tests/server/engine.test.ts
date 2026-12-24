import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import type { Mock } from 'vitest';
import type { SimResult } from '../../shared/types.ts';
import { loadSettings } from '../../server/config.ts';
import { loadProblem } from '../../server/problems/bank.ts';
import { ClaudeError } from '../../server/judge/claude.ts';
import type { Judge } from '../../server/judge/judges.ts';
import { BusyError, NotFoundError, PhaseError, ValidationError, createEngine, type Engine, type EngineDeps } from '../../server/sessions/engine.ts';
import { localDay } from '../../server/sessions/today.ts';
import type { SimOptions } from '../../server/sim/verilator.ts';

const problem = loadProblem('tests/fixtures/problems', 'mini');
const PNG = readFileSync('spikes/claude/halves.png').toString('base64');
const wbInput = { pngBase64: PNG, scene: { elements: [{ id: 't', type: 'text', text: 'WB-NOTE' }] }, ports: 'PORTS', tradeoffs: 'TRADEOFFS' };
const failSim = async (): Promise<SimResult> => ({ status: 'fail', tests: [{ name: 't', passed: false }], log: '' });
const passSim = async (): Promise<SimResult> => ({ status: 'pass', tests: [{ name: 't', passed: true }], log: 'ok' });

let eng: Engine;
let id: string;
let sessionsDir: string;
let clock: number;
let judge: { whiteboard: Mock<Judge['whiteboard']>; codeReview: Mock<Judge['codeReview']>; discussion: Mock<Judge['discussion']> };
let simulate: Mock<EngineDeps['simulate']>;
let lint: Mock<EngineDeps['lint']>;
const dirOf = (sid: string) => join(sessionsDir, sid);
const passWhiteboard = () => eng.submitWhiteboard(id, wbInput);
/** The page is open for `ms`: heartbeats every 30 s, as the session page sends them. */
const openFor = (ms: number) => {
  for (let left = ms; left > 0; left -= 30_000) {
    clock += Math.min(30_000, left);
    eng.heartbeat(id);
  }
};

/**
 * Starts and finishes a session of `mini`, a second after the last clock reading. The defaults give gold
 * (whiteboard 5, RTL 5, review 4, follow-ups 5 and 3); each option adds one weak spot. Returns its id.
 */
async function finishSession(o: { appeal?: boolean; rtlRuns?: number; giveUpFollowup?: boolean; activeMinutes?: number } = {}): Promise<string> {
  clock += 1000;
  const sid = (await eng.start('mini')).state.id;
  if (o.appeal) {
    judge.whiteboard.mockResolvedValueOnce({ missing: ['A'], satisfied: [], observations: '' });
    await eng.submitWhiteboard(sid, wbInput);
    await eng.appeal(sid);
  } else {
    await eng.submitWhiteboard(sid, wbInput);
  }
  for (let n = 1; n < (o.rtlRuns ?? 1); n++) {
    simulate.mockImplementationOnce(failSim);
    await eng.submitRtl(sid, 'BAD');
  }
  await eng.submitRtl(sid, 'GOOD');
  await eng.runReview(sid);
  if (o.giveUpFollowup) await eng.giveUp(sid, 'followup-0');
  else await eng.submitFollowup(sid, 0, { code: 'GOOD2' });
  for (let left = (o.activeMinutes ?? 0) * 60_000; left > 0; left -= 30_000) {
    clock += Math.min(30_000, left);
    eng.heartbeat(sid);
  }
  await eng.submitFollowup(sid, 1, { answer: 'a' });
  return sid;
}

beforeEach(async () => {
  sessionsDir = mkdtempSync(join(tmpdir(), 'engine-sessions-'));
  clock = Date.parse('2026-12-07T10:00:00Z');
  judge = {
    whiteboard: vi.fn<Judge['whiteboard']>(async () => ({ missing: [], satisfied: ['A', 'B', 'P'], observations: 'obs' })),
    codeReview: vi.fn<Judge['codeReview']>(async () => ({ score: 4, comments: 'c', met: [], unmet: [] })),
    discussion: vi.fn<Judge['discussion']>(async () => ({ score: 3, feedback: 'f', met: ['param'], unmet: ['width'] })),
  };
  simulate = vi.fn<EngineDeps['simulate']>(passSim);
  lint = vi.fn<EngineDeps['lint']>(async () => ['%Warning-X: lint']);
  eng = createEngine({ settings: { ...loadSettings(), sessionsDir }, problems: [problem], judge, selfGraded: () => false, simulate, lint, now: () => clock });
  ({ id } = (await eng.start('mini')).state);
});

describe('engine', () => {
  it('serves session files when sessionsDir is relative, as in config/settings.json', async () => {
    const relDir = relative(process.cwd(), mkdtempSync(join(tmpdir(), 'engine-rel-')));
    const relEng = createEngine({ settings: { ...loadSettings(), sessionsDir: relDir }, problems: [problem], judge, selfGraded: () => false, simulate, lint, now: () => clock });
    const rid = (await relEng.start('mini')).state.id;
    writeFileSync(join(relDir, rid, 'sim-attempt-1.log'), 'LOG');
    expect(readFileSync(relEng.sessionFile(rid, 'sim-attempt-1.log'), 'utf8')).toBe('LOG');
    expect(() => relEng.sessionFile(rid, '../../escape.log')).toThrow(NotFoundError);
  });

  it('rejects empty Ports or Tradeoffs without consuming a round', async () => {
    await expect(eng.submitWhiteboard(id, { ...wbInput, ports: '  ' })).rejects.toBeInstanceOf(ValidationError);
    await expect(eng.submitWhiteboard(id, { ...wbInput, tradeoffs: '' })).rejects.toBeInstanceOf(ValidationError);
    expect(eng.view(id).state.whiteboard.round).toBe(0);
    expect(judge.whiteboard).not.toHaveBeenCalled();
  });

  it('a judge failure keeps the round, and the clock stays paused until a retry succeeds (spec §6.4)', async () => {
    clock += 60_000; // a minute of whiteboard work
    judge.whiteboard.mockImplementationOnce(async () => {
      clock += 30_000;
      throw new ClaudeError('timeout', 'timeout');
    });
    await expect(eng.submitWhiteboard(id, wbInput)).rejects.toMatchObject({ kind: 'timeout' });
    expect(eng.view(id).state.whiteboard.round).toBe(0);
    openFor(600_000); // the error and Retry stay on screen for ten minutes
    let v = eng.view(id);
    expect(v.times.pausedForAi).toBe(true);
    expect(v.times.byPhase.whiteboard).toEqual({ activeMs: 60_000, aiWaitMs: 630_000 });
    judge.whiteboard.mockImplementationOnce(async () => {
      clock += 20_000;
      return { missing: [], satisfied: ['A', 'B', 'P'], observations: 'obs' };
    });
    await passWhiteboard();
    clock += 5_000;
    v = eng.view(id);
    expect(v.times.pausedForAi).toBe(false);
    expect(v.times.byPhase.whiteboard).toEqual({ activeMs: 60_000, aiWaitMs: 650_000 });
    expect(v.times.byPhase.rtl).toEqual({ activeMs: 5_000, aiWaitMs: 0 });
  });

  it('a second submit while one is in flight is BusyError', async () => {
    const first = eng.submitWhiteboard(id, wbInput);
    await expect(eng.submitWhiteboard(id, wbInput)).rejects.toBeInstanceOf(BusyError);
    await first;
  });

  it('rtl before passing the whiteboard is PhaseError', async () => await expect(eng.submitRtl(id, 'x')).rejects.toBeInstanceOf(PhaseError));

  it('saves the whiteboard round files and passes the scene text and PNG to the judge', async () => {
    await passWhiteboard();
    for (const f of ['whiteboard-r1.png', 'whiteboard-r1.excalidraw', 'whiteboard-r1.fields.json']) expect(existsSync(join(dirOf(id), f))).toBe(true);
    expect(JSON.parse(readFileSync(join(dirOf(id), 'whiteboard-r1.fields.json'), 'utf8'))).toEqual({ ports: 'PORTS', tradeoffs: 'TRADEOFFS' });
    expect(judge.whiteboard).toHaveBeenCalledWith(expect.objectContaining({ round: 1, ports: 'PORTS', sceneText: expect.stringContaining('WB-NOTE'), pngPath: join(dirOf(id), 'whiteboard-r1.png') }));
    expect(eng.latestWhiteboard(id)).toEqual({ scene: wbInput.scene, ports: 'PORTS', tradeoffs: 'TRADEOFFS' });
  });

  it('compile error counts an attempt and stays in rtl', async () => {
    await passWhiteboard();
    simulate.mockResolvedValueOnce({ status: 'compile_error', tests: [], log: 'err' });
    const { view } = await eng.submitRtl(id, 'bad');
    expect(view.state).toMatchObject({ phase: 'rtl', rtl: { attempts: 1, passed: false } });
    expect(existsSync(join(dirOf(id), 'rtl-attempt-1.sv'))).toBe(true);
    expect(readFileSync(join(dirOf(id), 'sim-attempt-1.log'), 'utf8')).toContain('err');
  });

  it('keeps the waveform under the attempt name and lints the passing file', async () => {
    await passWhiteboard();
    simulate.mockImplementationOnce(async (o: SimOptions) => {
      writeFileSync(join(o.workDir, 'wave.vcd'), '$date');
      return { status: 'pass', tests: [{ name: 't', passed: true }], log: 'ok', vcdPath: join(o.workDir, 'wave.vcd') };
    });
    const { sim, view } = await eng.submitRtl(id, 'GOOD');
    expect(sim.vcdPath).toBe('sim-attempt-1.vcd');
    expect(existsSync(join(dirOf(id), 'sim-attempt-1.vcd'))).toBe(true);
    expect(simulate).toHaveBeenCalledWith(expect.objectContaining({ tbDir: join(problem.dir, 'tb'), rtlFiles: [join(dirOf(id), 'rtl-attempt-1.sv')] }));
    expect(lint).toHaveBeenCalledWith([join(dirOf(id), 'rtl-attempt-1.sv')], 'dummy');
    expect(view.state.rtl).toMatchObject({ passed: true, lastPassingFile: 'rtl-attempt-1.sv', lintWarnings: ['%Warning-X: lint'] });
  });

  it('full flow: review, code follow-up starts from passing RTL, discussion shows reference points, observations only at done', async () => {
    await passWhiteboard();
    expect(eng.view(id).state.whiteboard.observations).toEqual([]);
    await eng.submitRtl(id, 'GOOD');
    expect(eng.view(id).state.phase).toBe('review');
    await eng.runReview(id);
    expect(judge.codeReview).toHaveBeenCalledWith(expect.objectContaining({ rtlCode: 'GOOD', lintWarnings: ['%Warning-X: lint'] }));
    expect(eng.view(id).currentFollowup).toMatchObject({ index: 0, type: 'code', starterCode: 'GOOD' });
    await eng.submitFollowup(id, 0, { code: 'GOOD2', notes: 'my notes' });
    expect(simulate).toHaveBeenLastCalledWith(expect.objectContaining({ tbDir: join(problem.dir, 'followups', '01-code', 'tb') }));
    expect(eng.view(id).currentFollowup).toMatchObject({ index: 1, type: 'discussion', prompt: problem.followups[1].prompt });
    const v = (await eng.submitFollowup(id, 1, { answer: 'my answer' })).view;
    expect(v.state.phase).toBe('done');
    expect(v.state.followups[0]).toMatchObject({ passed: true, notes: 'my notes', lastPassingFile: 'followup-01/rtl-attempt-1.sv' });
    expect(v.state.followups[1].referencePoints!.length).toBeGreaterThan(0);
    expect(readFileSync(join(dirOf(id), 'followup-02', 'answer.md'), 'utf8')).toBe('my answer');
    expect(v.state.whiteboard.observations).toEqual(['obs']);
    expect(v.scores).toMatchObject({ whiteboard: 5, rtl: 5, review: 4, followups: [5, 3] });
  });

  it('appeal passes a failed round and is flagged', async () => {
    judge.whiteboard.mockResolvedValueOnce({ missing: ['A'], satisfied: [], observations: '' });
    await eng.submitWhiteboard(id, wbInput);
    const v = await eng.appeal(id);
    expect(v.state).toMatchObject({ phase: 'rtl', whiteboard: { appealed: true, passed: true } });
    expect(eng.listSessions()[0].flags).toContain('appealed');
  });

  it('appeal before any failed round is PhaseError', async () => await expect(eng.appeal(id)).rejects.toBeInstanceOf(PhaseError));

  it('empty follow-up input is ValidationError', async () => {
    await passWhiteboard();
    await eng.submitRtl(id, 'GOOD');
    await eng.runReview(id);
    await expect(eng.submitFollowup(id, 0, { code: '  ' })).rejects.toBeInstanceOf(ValidationError);
    await eng.submitFollowup(id, 0, { code: 'GOOD2' });
    await expect(eng.submitFollowup(id, 1, { answer: '' })).rejects.toBeInstanceOf(ValidationError);
    await expect(eng.submitFollowup(id, 0, { code: 'again' })).rejects.toBeInstanceOf(PhaseError);
  });

  it('does not reveal future follow-ups or missed plus points before the end', async () => {
    judge.whiteboard.mockResolvedValueOnce({ missing: ['P'], satisfied: ['A', 'B'], observations: 'obs' });
    await passWhiteboard();
    const json = JSON.stringify(eng.view(id));
    for (const f of problem.followups) {
      expect(json).not.toContain(f.prompt);
      expect(json).not.toContain(`"id":"${f.id}"`);
    }
    expect(eng.view(id).state.whiteboard.missingPlus).toEqual([]);
  });

  it('times exclude AI wait, and summaries report flags and best time', async () => {
    judge.whiteboard.mockImplementationOnce(async () => {
      clock += 60_000; // the AI takes a minute
      return { missing: [], satisfied: ['A', 'B', 'P'], observations: '' };
    });
    clock += 30_000;
    await passWhiteboard();
    openFor(11 * 60_000); // past the 10-minute suggested time
    const v = eng.view(id);
    expect(v.times.byPhase.whiteboard).toEqual({ activeMs: 30_000, aiWaitMs: 60_000 });
    expect(v.times.overtime).toBe(true);
    expect(eng.listSessions()[0]).toMatchObject({ id, problemId: 'mini', title: problem.meta.title, whiteboardRounds: 1, flags: ['overtime'] });
    expect(eng.listProblems()[0]).toMatchObject({ meta: { id: 'mini' }, attempts: 1, lastPracticedAt: expect.any(String) });
  });

  it('time away from the page is cut from the clock', async () => {
    openFor(60_000);
    clock += 3_600_000; // the browser is closed for an hour
    expect(eng.heartbeat(id)).toEqual({ away: true });
    clock += 30_000;
    expect(eng.view(id).times.byPhase.whiteboard).toEqual({ activeMs: 90_000, aiWaitMs: 0 });
  });

  it('every request for the session is a sign of life', async () => {
    clock += 90_000;
    eng.view(id); // a view is a sign of life, so the next gap starts here
    clock += 90_000;
    expect(eng.heartbeat(id)).toEqual({ away: false }); // 90 s since the view, under the 2-minute limit
    clock += 3_600_000; // an hour with no request at all
    expect(eng.view(id).times.byPhase.whiteboard!.activeMs).toBe(180_000); // the hour is not counted
  });

  it('an in-progress session nobody has open stops growing in the listings', async () => {
    openFor(60_000);
    clock += 3_600_000;
    expect(eng.listSessions()[0].totalActiveMs).toBe(60_000);
  });

  it('a session from before this change stops at its last saved action', async () => {
    rmSync(join(dirOf(id), 'presence.json'));
    const savedAt = new Date(clock + 60_000); // state.json last saved a minute in, e.g. by a testbench run
    utimesSync(join(dirOf(id), 'state.json'), savedAt, savedAt);
    clock += 3_600_000;
    expect(eng.listSessions()[0].totalActiveMs).toBe(60_000);
    expect(eng.heartbeat(id)).toEqual({ away: true });
    expect(eng.view(id).times.byPhase.whiteboard!.activeMs).toBe(60_000);
  });

  it('a session from before this change uses its last timer event when that is later than the last save', async () => {
    clock += 90_000;
    await passWhiteboard(); // last timer event: RTL starts 90 s in
    rmSync(join(dirOf(id), 'presence.json'));
    utimesSync(join(dirOf(id), 'state.json'), new Date(0), new Date(0)); // e.g. a folder restored with an old save time
    clock += 3_600_000;
    expect(eng.listSessions()[0].totalActiveMs).toBe(90_000);
    expect(eng.view(id).times.byPhase.whiteboard!.activeMs).toBe(90_000);
  });

  it('a heartbeat is answered while another request for the session runs, and survives its save', async () => {
    let answer!: () => void;
    judge.whiteboard.mockImplementationOnce(
      () => new Promise((r) => { answer = () => r({ missing: [], satisfied: ['A', 'B', 'P'], observations: '' }); }),
    );
    const pending = passWhiteboard();
    for (let i = 0; i < 6; i++) { // a 3-minute AI call with the page open
      clock += 30_000;
      expect(eng.heartbeat(id)).toEqual({ away: false });
    }
    answer();
    await pending;
    clock += 30_000;
    expect(eng.heartbeat(id)).toEqual({ away: false });
    expect(eng.view(id).times.byPhase.whiteboard).toEqual({ activeMs: 0, aiWaitMs: 180_000 });
  });

  it('a heartbeat for an unknown session is NotFoundError', () => expect(() => eng.heartbeat('nope')).toThrow(NotFoundError));

  it('unknown ids are NotFoundError', async () => {
    expect(() => eng.view('nope')).toThrow(NotFoundError);
    expect(() => eng.view('../etc')).toThrow(NotFoundError);
    await expect(eng.start('no-such-problem')).rejects.toBeInstanceOf(NotFoundError);
  });
  it("deleting a problem's records moves its sessions to _deleted and resets its summary", async () => {
    const second = (await eng.start('mini')).state.id;
    expect(eng.deleteProblemSessions('mini')).toEqual({ deleted: 2 });
    expect(existsSync(dirOf(id))).toBe(false);
    expect(existsSync(join(sessionsDir, '_deleted', id, 'state.json'))).toBe(true);
    expect(existsSync(join(sessionsDir, '_deleted', second, 'state.json'))).toBe(true);
    expect(eng.listSessions()).toEqual([]);
    expect(eng.listProblems()).toEqual([{ meta: problem.meta, attempts: 0, standing: 'unplaced', finishedSessions: 0 }]);
    expect(eng.deleteProblemSessions('mini')).toEqual({ deleted: 0 });
  });

  it("leaves other problems' sessions alone", async () => {
    const otherId = '2026-12-07T090000_other';
    mkdirSync(dirOf(otherId));
    const state = JSON.parse(readFileSync(join(dirOf(id), 'state.json'), 'utf8'));
    writeFileSync(join(dirOf(otherId), 'state.json'), JSON.stringify({ ...state, id: otherId, problemId: 'other' }));
    eng.deleteProblemSessions('mini');
    expect(eng.listSessions().map((s) => s.id)).toEqual([otherId]);
  });

  it('moves a folder whose name differs from its id (a copy restored or duplicated by hand) by its folder name', () => {
    cpSync(dirOf(id), join(sessionsDir, `${id} copy`), { recursive: true });
    expect(eng.deleteProblemSessions('mini')).toEqual({ deleted: 2 });
    expect(readdirSync(sessionsDir)).toEqual(['_deleted']);
    expect(readdirSync(join(sessionsDir, '_deleted')).sort()).toEqual([id, `${id} copy`]);
    expect(eng.listSessions()).toEqual([]);
  });

  it('adds a suffix when the name is already taken in _deleted', () => {
    mkdirSync(join(sessionsDir, '_deleted', id), { recursive: true });
    eng.deleteProblemSessions('mini');
    expect(existsSync(join(sessionsDir, '_deleted', `${id}-2`, 'state.json'))).toBe(true);
  });

  it('refuses while a request for one of its sessions is in flight, and moves nothing', async () => {
    const first = eng.submitWhiteboard(id, wbInput);
    expect(() => eng.deleteProblemSessions('mini')).toThrow(BusyError);
    await first;
    expect(existsSync(dirOf(id))).toBe(true);
  });

  it('deleting records of an unknown problem is NotFoundError', () => {
    expect(() => eng.deleteProblemSessions('nope')).toThrow(NotFoundError);
  });

  it('giving up on RTL skips the code review and starts the code follow-up from the last attempt', async () => {
    await passWhiteboard();
    simulate.mockImplementationOnce(failSim);
    await eng.submitRtl(id, 'BAD');
    const v = await eng.giveUp(id, 'rtl');
    expect(v.state.phase).toBe('followup-0');
    expect(v.state.rtl).toMatchObject({ passed: false, gaveUp: true, attempts: 1 });
    expect(v.currentFollowup).toMatchObject({ index: 0, starterCode: 'BAD' });
    expect(v.scores.rtl).toBeUndefined();
    expect(judge.codeReview).not.toHaveBeenCalled();
    expect(eng.listSessions()[0].flags).toContain('gave-up-rtl');
  });

  it("a code follow-up names its own module, or the problem's when it has none", async () => {
    const own = problem.followups[0].topModule;
    try {
      problem.followups[0].topModule = 'dummy_v2';
      await passWhiteboard();
      expect((await eng.giveUp(id, 'rtl')).currentFollowup!.topModule).toBe('dummy_v2');
      problem.followups[0].topModule = undefined;
      expect(eng.view(id).currentFollowup!.topModule).toBe('dummy');
      expect((await eng.giveUp(id, 'followup-0')).currentFollowup).not.toHaveProperty('topModule'); // a discussion
    } finally {
      problem.followups[0].topModule = own;
    }
  });

  it('giving up on RTL before any run leaves the follow-up without starter code', async () => {
    await passWhiteboard();
    expect((await eng.giveUp(id, 'rtl')).currentFollowup!.starterCode).toBeUndefined();
  });

  it('giving up on a code follow-up moves to the next follow-up', async () => {
    await passWhiteboard();
    await eng.submitRtl(id, 'GOOD');
    await eng.runReview(id);
    const v = await eng.giveUp(id, 'followup-0');
    expect(v.state.phase).toBe('followup-1');
    expect(v.state.followups[0]).toMatchObject({ passed: false, gaveUp: true });
    expect(eng.listSessions()[0].flags).toContain('gave-up-followup-1');
  });

  it('a finished session with a gave-up phase counts as an attempt but sets no best time', async () => {
    await passWhiteboard();
    await eng.giveUp(id, 'rtl');
    await eng.giveUp(id, 'followup-0');
    await eng.submitFollowup(id, 1, { answer: 'a' });
    expect(eng.view(id).state.phase).toBe('done');
    const summary = eng.listProblems()[0];
    expect(summary.attempts).toBe(1);
    expect(summary.bestTotalMs).toBeUndefined();
  });

  it('giving up is refused on the whiteboard and on a discussion follow-up', async () => {
    await expect(eng.giveUp(id, 'whiteboard')).rejects.toBeInstanceOf(PhaseError);
    await passWhiteboard();
    await eng.giveUp(id, 'rtl');
    await eng.giveUp(id, 'followup-0');
    await expect(eng.giveUp(id, 'followup-1')).rejects.toBeInstanceOf(PhaseError); // followup-1 is a discussion
  });

  it('giving up names its phase: a request for a phase the session has left is refused and changes nothing', async () => {
    await passWhiteboard();
    await eng.giveUp(id, 'rtl'); // now in followup-0, a code follow-up
    await expect(eng.giveUp(id, 'rtl')).rejects.toBeInstanceOf(PhaseError);
    const v = eng.view(id);
    expect(v.state.phase).toBe('followup-0');
    expect(v.state.followups[0].gaveUp).toBeFalsy();
  });

  it('today: an unfinished session leaves its problem new; one finished today is neither; the next day it is up for review', async () => {
    expect(eng.today()).toEqual({ newProblemId: 'mini' }); // only the unfinished session of beforeEach
    const sid = await finishSession();
    expect(eng.today()).toEqual({});
    clock += 24 * 3_600_000;
    expect(eng.today()).toEqual({
      review: { problemId: 'mini', reason: 'scores', averageScore: 4.4, lastPracticedAt: eng.view(sid).state.createdAt, standing: 'gold' },
    });
  });

  it('today: abandoning a problem whose last finished run was gold makes no hot spot', async () => {
    await finishSession();
    clock += 24 * 3_600_000;
    const abandoned = (await eng.start('mini')).state;
    expect(eng.today()).toEqual({}); // started today
    clock += 24 * 3_600_000;
    expect(eng.today().review).toMatchObject({ reason: 'scores', standing: 'gold', lastPracticedAt: abandoned.createdAt });
    expect(eng.listProblems()[0].lastPracticedAt).toBe(abandoned.createdAt); // the day the cell's card gives
  });

  it('today offers a problem with no sessions as new', () => {
    const fresh = createEngine({ settings: { ...loadSettings(), sessionsDir: mkdtempSync(join(tmpdir(), 'engine-today-')) }, problems: [problem], judge, selfGraded: () => false, simulate, lint, now: () => clock });
    expect(fresh.today()).toEqual({ newProblemId: 'mini' });
  });

  it('today ignores sessions of problems that are not in the bank', () => {
    const other = createEngine({ settings: { ...loadSettings(), sessionsDir }, problems: [], judge, selfGraded: () => false, simulate, lint, now: () => clock });
    clock += 24 * 3_600_000;
    expect(other.today()).toEqual({});
  });

  it('standing follows the latest finished session', async () => {
    await finishSession();
    expect(eng.listProblems()[0]).toMatchObject({ standing: 'gold', finishedSessions: 1 });
    const worse = await finishSession({ rtlRuns: 8 });
    expect(eng.listProblems()[0]).toMatchObject({ standing: 'placed', finishedSessions: 2 });
    expect(eng.listProblems()[0].lastAverageScore).toBeCloseTo(3.6);
    expect(eng.view(worse).result).toEqual({ standing: 'placed', goldMisses: ['low-average'] });
  });

  it('the view of a finished session names every weak spot, and the listing agrees', async () => {
    const sid = await finishSession({ appeal: true, giveUpFollowup: true, activeMinutes: 11 });
    expect(eng.view(sid).result).toEqual({ standing: 'hot', goldMisses: ['followup-gave-up', 'overtime', 'whiteboard-help'] });
    expect(eng.listProblems()[0].standing).toBe('hot');
  });

  it('an unfinished newer session changes no standing and is resumable', async () => {
    await finishSession();
    clock += 1000;
    const open = (await eng.start('mini')).state.id;
    expect(eng.listProblems()[0]).toMatchObject({ standing: 'gold', resumeSessionId: open });
    expect(eng.view(open).result).toBeUndefined();
  });

  it('an unfinished session older than the latest finished one is not resumable', async () => {
    // `id` from beforeEach is unfinished and older
    await finishSession();
    expect(eng.listProblems()[0].resumeSessionId).toBeUndefined();
  });

  it('an abandoned-only problem is not placed and resumable', () =>
    expect(eng.listProblems()[0]).toMatchObject({ standing: 'unplaced', finishedSessions: 0, resumeSessionId: id }));

  it('ignores sessions of problems that are not in the bank', async () => {
    const sid = await finishSession({ rtlRuns: 8 });
    const goneId = '2026-12-08T090000_gone';
    cpSync(dirOf(sid), dirOf(goneId), { recursive: true });
    const state = JSON.parse(readFileSync(join(dirOf(goneId), 'state.json'), 'utf8'));
    writeFileSync(join(dirOf(goneId), 'state.json'), JSON.stringify({ ...state, id: goneId, problemId: 'gone', createdAt: '2026-12-08T09:00:00.000Z' }));
    expect(eng.listProblems()).toHaveLength(1);
    expect(eng.listProblems()[0]).toMatchObject({ meta: { id: 'mini' }, standing: 'placed', finishedSessions: 1 });
  });

  it('lastFinishedAt is the time the session reached done', async () => {
    await finishSession({ activeMinutes: 5 });
    const doneAt = clock;
    clock += 3_600_000;
    expect(eng.listProblems()[0].lastFinishedAt).toBe(new Date(doneAt).toISOString());
  });

  it('progress: a session counts on the day it finished, not the day it started', async () => {
    await passWhiteboard();
    await eng.submitRtl(id, 'GOOD');
    await eng.runReview(id);
    await eng.submitFollowup(id, 0, { code: 'GOOD2' });
    const started = localDay(clock);
    clock += 2 * 24 * 3_600_000;
    await eng.submitFollowup(id, 1, { answer: 'a' });
    const p = eng.progress();
    expect(p).toMatchObject({ today: localDay(clock), lastFinishedDay: localDay(clock), streakDays: 1 });
    expect(p.days.at(-1)!.finished).toBe(1);
    expect(p.days.find((d) => d.day === started)!.finished).toBe(0);
  });

  it('progress falls back to the start time for a session with no events, in the bank or not', () => {
    const state = JSON.parse(readFileSync(join(dirOf(id), 'state.json'), 'utf8'));
    for (const problemId of ['mini', 'gone']) {
      const sid = `2026-12-05T090000_${problemId}`;
      mkdirSync(dirOf(sid));
      writeFileSync(join(dirOf(sid), 'state.json'), JSON.stringify({ ...state, id: sid, problemId, createdAt: '2026-12-05T09:00:00.000Z', phase: 'done', events: [] }));
    }
    const day = localDay(Date.parse('2026-12-05T09:00:00.000Z'));
    expect(eng.progress().days.find((d) => d.day === day)!.finished).toBe(2);
    expect(eng.progress().lastFinishedDay).toBe(day);
    expect(eng.listProblems()[0]).toMatchObject({ finishedSessions: 1, lastFinishedAt: '2026-12-05T09:00:00.000Z' });
  });
});
