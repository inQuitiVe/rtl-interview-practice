import type { SessionView, SimResult } from '../../shared/types.ts';
import { mascotLine, phaseInstruction, type MascotInput } from '../../web/src/lib/mascot.ts';

const view = (phase: string, over: { attempts?: number; hints?: string[]; paused?: boolean } = {}): SessionView =>
  ({
    state: {
      phase, rtl: { attempts: over.attempts ?? 0, passed: false, lintWarnings: [] }, followups: [{}, {}],
      whiteboard: { round: 1, revealedPoints: [], visibleHints: (over.hints ?? []).map((text, i) => ({ pointId: `p${i}`, text })) },
    },
    problem: { meta: { topModule: 'fifo', suggestedMinutes: 30 }, followupCount: 2 },
    ...(phase.startsWith('followup-') ? { currentFollowup: { index: Number(phase.slice(9)), title: 'Almost full' } } : {}),
    times: { byPhase: {}, totalActiveMs: 0, overtime: false, pausedForAi: over.paused ?? false, computedAt: 0 },
  }) as unknown as SessionView;
const FAIL: SimResult = { status: 'fail', log: '', tests: [{ name: 'reset', passed: true }, { name: 'fill', passed: false, cycle: 42 }, { name: 'drain', passed: false, cycle: 7 }] };
const PASS: SimResult = { status: 'pass', log: '', tests: [{ name: 'reset', passed: true }, { name: 'fill', passed: true }] };
const line = (over: Partial<MascotInput> = {}) => mascotLine({ view: view('rtl'), waiting: false, lastSim: null, returned: false, totalMs: 0, ...over });
const OVER = 30 * 60_000 + 1;
const RTL = 'Implement fifo. A hidden testbench checks it. Run it as often as you need; the number of runs counts toward the score.';

describe('phaseInstruction', () => {
  it.each([
    [view('whiteboard'), 'Plan before you write RTL: draw the block diagram, list the ports, and argue the tradeoffs. A strict reviewer checks the plan for the key points of this problem; up to 3 rounds.'],
    [view('rtl'), RTL],
    [view('review', { attempts: 1 }), 'Your RTL passed the testbench after 1 run. Next, an AI reviewer reads it for structure, coding style, and hardware intent.'],
    [view('review', { attempts: 3 }), 'Your RTL passed the testbench after 3 runs. Next, an AI reviewer reads it for structure, coding style, and hardware intent.'],
    [view('followup-1'), 'Follow-up 2 of 2: Almost full'],
    [view('done'), ''],
  ])('%#', (v, text) => expect(phaseInstruction(v)).toBe(text));

  it.each([
    [view('whiteboard'), 'Plan before you write RTL: draw the block diagram, list the ports, and argue the tradeoffs. You then check the plan yourself, questions first and the key points after; up to 3 rounds.'],
    [view('review', { attempts: 1 }), 'Your RTL passed the testbench after 1 run. Next, check it yourself for structure, coding style, and hardware intent.'],
    [view('review', { attempts: 3 }), 'Your RTL passed the testbench after 3 runs. Next, check it yourself for structure, coding style, and hardware intent.'],
  ])('names no AI when the user grades: %#', (v, text) => expect(phaseInstruction({ ...v, selfGraded: true })).toBe(text));
});

describe('mascotLine', () => {
  it('thinks while the AI reads', () => {
    const thinking = { pose: 'thinking', lines: ['Reading it now. The clock is paused.'] };
    expect(line({ waiting: true })).toEqual(thinking);
    expect(line({ waiting: true, lastSim: FAIL, returned: true })).toEqual(thinking);
  });

  it('does not claim to be reading after a failed call, when the clock is paused but nothing runs', () => {
    expect(line({ view: view('review', { attempts: 1, paused: true }) })).toEqual({ pose: 'standing', lines: [phaseInstruction(view('review', { attempts: 1 }))] });
  });

  it('does not announce the next phase while a finished one is still on screen', () => {
    expect(line({ view: view('followup-0'), between: true })).toEqual({ pose: 'standing', lines: [] });
    expect(line({ view: view('followup-0'), between: true, lastSim: PASS }).lines).toEqual(['All 2 passed.']);
  });

  it('sleeps after time away', () => {
    expect(line({ returned: true, lastSim: FAIL })).toEqual({ pose: 'asleep', lines: ['Welcome back. The time away was not counted.'] });
  });

  it('says the whiteboard hints word for word', () => {
    const hints = ['Where does the pointer wrap?', 'What happens when both sides move?'];
    expect(line({ view: view('whiteboard', { hints }), totalMs: OVER })).toEqual({ pose: 'standing', lines: hints });
    expect(line({ view: view('rtl', { hints }) }).lines).toEqual([RTL]); // hints belong to the whiteboard phase only
  });

  it('speaks of the open check before the hints and the last run', () => {
    const asking: SessionView = { ...view('whiteboard', { hints: ['Where does the pointer wrap?'] }), check: { step: 'questions', questions: [] } };
    expect(line({ view: asking })).toEqual({ pose: 'standing', lines: ['Can your plan answer these? The clock is paused.'] });
    const ticking: SessionView = { ...view('review'), check: { step: 'points', points: [] } };
    expect(line({ view: ticking, lastSim: PASS })).toEqual({ pose: 'standing', lines: ['Tick only what your work really covers. The clock is paused.'] });
    expect(line({ view: ticking, returned: true }).pose).toBe('asleep');
  });

  it('names the first mismatch of a failed run', () => {
    expect(line({ lastSim: FAIL, totalMs: OVER })).toEqual({ pose: 'standing', lines: ['2 of 3 failed. First mismatch: fill at cycle 42.'] });
    expect(line({ lastSim: { ...FAIL, tests: [{ name: 'fill', passed: false }] } }).lines).toEqual(['1 of 1 failed. First mismatch: fill.']);
  });

  it('a failed run without a failing test stopped early', () => {
    expect(line({ lastSim: { ...FAIL, tests: PASS.tests } })).toEqual({ pose: 'standing', lines: ['Stopped early after 2 passed tests.'] });
    expect(line({ lastSim: { ...FAIL, tests: [PASS.tests[0]] } }).lines).toEqual(['Stopped early after 1 passed test.']);
    expect(line({ lastSim: { ...FAIL, tests: [] } }).lines).toEqual(['No results.']);
  });

  it('is pleased with a pass', () => expect(line({ lastSim: PASS })).toEqual({ pose: 'pleased', lines: ['All 2 passed.'] }));

  it('mentions overtime once the total is past the suggested time', () => {
    expect(line({ totalMs: OVER })).toEqual({ pose: 'standing', lines: ['Past the suggested 30 minutes. It is only flagged; keep going.'] });
    expect(line({ totalMs: OVER - 1 }).lines).toEqual([RTL]);
  });

  it('a compile error or a timeout leaves the instruction', () => {
    expect(line({ lastSim: { status: 'compile_error', log: 'x', tests: [] } })).toEqual({ pose: 'standing', lines: [RTL] });
    expect(line({ lastSim: { status: 'timeout', log: '', tests: [] } }).lines).toEqual([RTL]);
  });
});
