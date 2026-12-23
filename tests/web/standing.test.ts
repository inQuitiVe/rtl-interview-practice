import type { Standing } from '../../shared/types.ts';
import { chipMarking, progressCounts, standingLabel } from '../../web/src/lib/standing.ts';
import { summary } from './fixtures.ts';

const bank = (...standings: Standing[]) => standings.map((standing, i) => summary(`p${i}`, `P${i}`, {
  standing,
  meta: { difficulty: (['easy', 'easy', 'medium', 'hard', 'hard'] as const)[i % 5] },
  // P0 finished last: local time, so the marking's date does not depend on the time zone of the machine
  ...(standing === 'unplaced' ? {} : { lastFinishedAt: new Date(2026, 11, 18 - i, 10).toISOString() }),
}));

it('names each standing', () => {
  expect((['unplaced', 'placed', 'gold', 'hot'] as const).map(standingLabel)).toEqual(['not placed', 'placed', 'gold', 'hot']);
});

it('placed counts gold and never hot', () => {
  expect(progressCounts(bank('gold', 'gold', 'placed', 'hot', 'unplaced'))).toEqual({
    total: 5, placed: 3, gold: 2, hot: 1,
    byDifficulty: { easy: { placed: 2, total: 2 }, medium: { placed: 1, total: 1 }, hard: { placed: 0, total: 2 } },
  });
});

it('chip marking', () => {
  expect(chipMarking(bank('gold', 'gold', 'placed', 'hot', 'unplaced'))).toEqual(['RTL PRACTICE', '5 CELLS · 3 PLACED', 'TAPE-OUT WHEN FULL']);
  expect(chipMarking(bank('gold', 'gold', 'placed', 'hot', 'placed'))[2]).toBe('TAPE-OUT WHEN FULL');
  expect(chipMarking(bank('gold', 'placed', 'placed', 'gold', 'placed'))[2]).toBe('TAPED OUT 2026-12-18');
  expect(chipMarking(bank('gold', 'gold', 'gold', 'gold', 'gold'))[2]).toBe('GOLDEN SAMPLE');
  expect(chipMarking([])).toEqual(['RTL PRACTICE', '0 CELLS · 0 PLACED', 'TAPE-OUT WHEN FULL']);
});
