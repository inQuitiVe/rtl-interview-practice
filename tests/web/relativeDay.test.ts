import { relativeDay } from '../../web/src/lib/relativeDay.ts';

const now = new Date(2026, 11, 8, 0, 10).getTime();

it('counts local calendar days', () => {
  expect(relativeDay(new Date(2026, 11, 8, 0, 1).toISOString(), now)).toBe('today');
  expect(relativeDay(new Date(2026, 11, 7, 23, 50).toISOString(), now)).toBe('yesterday');
  expect(relativeDay(new Date(2026, 11, 5, 23, 0).toISOString(), now)).toBe('3 days ago');
});
