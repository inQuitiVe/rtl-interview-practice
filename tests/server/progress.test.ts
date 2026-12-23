process.env.TZ = 'America/Los_Angeles'; // daylight saving ends there on 2026-11-01

import { progressOf } from '../../server/sessions/progress.ts';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

describe('progressOf', () => {
  it('no session: streak 0, 70 empty days ending today', () => {
    const p = progressOf([], at(2026, 12, 22));
    expect(p).toMatchObject({ today: '2026-12-22', streakDays: 0 });
    expect(p.lastFinishedDay).toBeUndefined();
    expect(p.days).toHaveLength(70);
    expect(p.days[69]).toEqual({ day: '2026-12-22', finished: 0 });
    expect(p.days[0].day).toBe('2026-10-14');
  });

  it('a streak ending today or yesterday counts; a gap ends it', () => {
    expect(progressOf([at(2026, 12, 22), at(2026, 12, 21), at(2026, 12, 20)], at(2026, 12, 22)).streakDays).toBe(3);
    expect(progressOf([at(2026, 12, 21), at(2026, 12, 20)], at(2026, 12, 22)).streakDays).toBe(2);
    expect(progressOf([at(2026, 12, 20)], at(2026, 12, 22))).toMatchObject({ streakDays: 0, lastFinishedDay: '2026-12-20' });
    expect(progressOf([at(2026, 12, 22), at(2026, 12, 20)], at(2026, 12, 22)).streakDays).toBe(1);
  });

  it('counts two sessions finished on one day as one streak day and two in the calendar', () => {
    const p = progressOf([at(2026, 12, 22, 9), at(2026, 12, 22, 21)], at(2026, 12, 22, 23));
    expect(p.streakDays).toBe(1);
    expect(p.days[69].finished).toBe(2);
  });

  it('counts calendar days across the end of daylight saving', () => {
    const p = progressOf([at(2026, 10, 31, 23), at(2026, 11, 1, 23), at(2026, 11, 2, 1)], at(2026, 11, 2, 12));
    expect(p.streakDays).toBe(3);
    expect(new Set(p.days.map((d) => d.day)).size).toBe(70);
    expect(p.days.slice(-3).map((d) => d.day)).toEqual(['2026-10-31', '2026-11-01', '2026-11-02']);
  });

  it('a session older than 70 days still sets lastFinishedDay', () =>
    expect(progressOf([at(2026, 1, 5)], at(2026, 12, 22))).toMatchObject({ lastFinishedDay: '2026-01-05', streakDays: 0 }));

  it('a streak longer than the calendar is counted in full', () => {
    const days = Array.from({ length: 80 }, (_, i) => new Date(2026, 11, 22 - i, 12).getTime());
    expect(progressOf(days, at(2026, 12, 22)).streakDays).toBe(80);
  });
});
