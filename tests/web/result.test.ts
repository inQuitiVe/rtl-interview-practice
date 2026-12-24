import type { Standing } from '../../shared/types.ts';
import { earlierLine, goldMissLines, placedLine, stampText, versusLine, wasSelfChecked } from '../../web/src/lib/result.ts';
import { finishedView, run } from './resultView.ts';

it('stamps', () => {
  expect((['gold', 'placed', 'hot'] as Standing[]).map(stampText)).toEqual(['GOLD', 'PLACED', 'HOT SPOT']);
});

it('says what the session did to the die', () => {
  expect(placedLine('gold', 5, 29)).toBe('A golden cell. 5 of 29 placed.');
  expect(placedLine('placed', 5, 29)).toBe('One cell placed on your die. 5 of 29.');
  expect(placedLine('hot', 4, 29)).toBe('Not placed: this cell is a hot spot. 4 of 29 placed.');
});

it('an earlier run speaks of the cell as it is now', () => {
  expect(earlierLine('gold', 5, 29)).toBe('An earlier run: the cell is gold now. 5 of 29 placed.');
  expect(earlierLine('hot', 4, 29)).toBe('An earlier run: the cell is hot now. 4 of 29 placed.');
});

describe('goldMissLines', () => {
  const followup = (gaveUp: boolean) => ({ id: 'f', type: 'code', attempts: 1, passed: !gaveUp, gaveUp });

  it('one line for each part of the rule that was missed, in order', () => {
    const view = finishedView({
      misses: ['rtl-not-passed', 'followup-gave-up', 'overtime', 'whiteboard-help', 'low-average'],
      state: { rtl: { attempts: 1, passed: false, gaveUp: true, lintWarnings: [] }, followups: [followup(true), followup(false), followup(true)] },
      scores: { whiteboard: 4, rtl: 1, followups: [undefined, 3, undefined] }, totalMs: 2_549_000,
    });
    expect(goldMissLines(view)).toEqual([
      'The RTL did not pass.',
      'Follow-up 1 was given up.',
      'Follow-up 3 was given up.',
      'Over the suggested 30 minutes (42:29).',
      'The whiteboard passed on an appeal.',
      'Average score 2.7 is under 4.0: RTL 1/5, Follow-up 2 3/5.',
    ]);
  });

  it('a missed must point, or a whiteboard that never passed', () => {
    const wb = finishedView().state.whiteboard;
    const lines = (over: object) => goldMissLines(finishedView({ misses: ['whiteboard-help'], state: { whiteboard: { ...wb, appealed: false, ...over } } }));
    expect(lines({ completedWithHints: true })).toEqual(['The whiteboard missed a must point.']);
    expect(lines({ passed: false })).toEqual(['The whiteboard did not pass.']);
  });

  it('no score at all', () => expect(goldMissLines(finishedView({ misses: ['low-average'], scores: { followups: [] } }))).toEqual(['No phase has a score.']));

  it('nothing for gold', () => expect(goldMissLines(finishedView({ standing: 'gold', misses: [] }))).toEqual([]));
});

it('knows which phases the user checked themself', () => {
  const plain = finishedView().state;
  const followup = plain.followups[0];
  const marked = finishedView({ state: {
    whiteboard: { ...plain.whiteboard, selfChecked: true }, review: { ...plain.review, selfChecked: true },
    followups: [followup, { ...followup, selfChecked: true }],
  } }).state;
  for (const key of ['whiteboard', 'review', 'followup-1'] as const) {
    expect(wasSelfChecked(marked, key)).toBe(true);
    expect(wasSelfChecked(plain, key)).toBe(false);
  }
  expect(wasSelfChecked(marked, 'followup-0')).toBe(false);
  // The testbench judges the RTL, whoever grades the rest.
  expect(wasSelfChecked(marked, 'rtl')).toBe(false);
  expect(wasSelfChecked(marked, 'done')).toBe(false);
});

describe('versusLine', () => {
  const mine = run('S1', 13, 1_681_000);
  it('compares the total with the other finished runs', () => {
    expect(versusLine([mine], 'S1')).toBe('Your first full run: 28:01.');
    expect(versusLine([mine, run('S2', 18, 2_549_000)], 'S1')).toBe('Your fastest run, 14:28 ahead of the next.');
    expect(versusLine([mine, run('S2', 18, 1_600_000)], 'S1')).toBe('01:21 behind your best.');
    expect(versusLine([mine, run('S2', 18, 1_681_000)], 'S1')).toBe('As fast as your best.');
  });
  it('leaves given-up and unfinished runs out of the comparison', () => {
    expect(versusLine([mine, run('S2', 18, 5_000, { flags: ['gave-up-rtl'] }), run('S3', 19, 4_000, { phase: 'rtl' })], 'S1')).toBe('Your first full run: 28:01.');
    expect(versusLine([{ ...mine, flags: ['gave-up-followup-1'] }], 'S1')).toBe('A given-up phase keeps this run out of your best times.');
  });
  it('has nothing to say about a run it does not know', () => expect(versusLine([], 'S1')).toBe(''));
});
