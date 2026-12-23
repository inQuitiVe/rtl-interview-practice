process.env.TZ = 'Asia/Taipei';

import type { PhaseScores, SessionState } from '../../shared/types.ts';
import { pickToday, type ProblemRecord } from '../../server/sessions/today.ts';

interface RecOpts { rtlPassed?: boolean; rtlGaveUp?: boolean; followupGaveUp?: boolean; wbHelp?: boolean; scores?: Partial<PhaseScores> }

function rec(problemId: string, at?: Date, o: RecOpts = {}): ProblemRecord {
  if (!at) return { problemId };
  const state: SessionState = {
    id: `${problemId}-${at.getTime()}`, problemId, createdAt: at.toISOString(), phase: 'done', events: [],
    whiteboard: { round: 1, passed: true, completedWithHints: !!o.wbHelp, appealed: false, visibleHints: [], revealedPoints: [], missingPlus: [], observations: [] },
    rtl: { attempts: 1, passed: o.rtlPassed !== false, lintWarnings: [], gaveUp: o.rtlGaveUp },
    followups: o.followupGaveUp ? [{ id: 'f', type: 'code', attempts: 1, passed: false, gaveUp: true }] : [],
  };
  const standing = o.rtlPassed === false || o.followupGaveUp ? 'hot' as const : 'gold' as const;
  return { problemId, latest: { state, scores: { rtl: 5, followups: [], ...o.scores }, standing }, lastStartedAt: at.toISOString() };
}

const NOW = new Date(2026, 11, 8, 12, 0).getTime();
const daysAgo = (n: number, h = 9) => new Date(2026, 11, 8 - n, h, 0);

describe('pickToday', () => {
  it('new pick: a never-tried problem, the same all day', () => {
    const recs = [rec('a'), rec('b'), rec('c'), rec('d', daysAgo(7))];
    const morning = pickToday(recs, new Date(2026, 11, 8, 0, 5).getTime()).newProblemId;
    expect(['a', 'b', 'c']).toContain(morning);
    expect(pickToday(recs, new Date(2026, 11, 8, 23, 55).getTime()).newProblemId).toBe(morning);
  });

  it('new pick: once it has a session, another never-tried problem takes its place', () => {
    const ids = ['a', 'b', 'c'];
    const first = pickToday(ids.map((i) => rec(i)), NOW).newProblemId!;
    const next = pickToday(ids.map((i) => (i === first ? rec(i, new Date(2026, 11, 8, 10)) : rec(i))), NOW).newProblemId;
    expect(next).not.toBe(first);
    expect(ids).toContain(next);
  });

  it('new pick: starting a different never-tried problem leaves it alone; starting it moves it on', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    const pickWith = (started: string[]) =>
      pickToday(ids.map((i) => (started.includes(i) ? rec(i, new Date(2026, 11, 8, 10)) : rec(i))), NOW).newProblemId!;
    const p = pickWith([]);
    for (const other of ids.filter((i) => i !== p)) expect(pickWith([other])).toBe(p);
    expect(pickWith(ids.filter((i) => i !== p))).toBe(p);
    const next = pickWith([p]);
    expect(next).not.toBe(p);
    expect(ids).toContain(next);
  });

  it('new pick: none when every problem has a session', () =>
    expect(pickToday([rec('a', daysAgo(2))], NOW).newProblemId).toBeUndefined());

  it('review: practiced today means the local day, not the UTC day', () => {
    // 00:30 on 8 Dec in Taipei is still 7 Dec in UTC
    const recs = [rec('just-after-midnight', new Date(2026, 11, 8, 0, 30), { rtlPassed: false }), rec('yesterday', new Date(2026, 11, 7, 23, 30))];
    expect(pickToday(recs, NOW).review?.problemId).toBe('yesterday');
  });

  it('review: RTL not passed, then a given-up follow-up, then whiteboard help, then scores', () => {
    const recs = [
      rec('scores', daysAgo(9), { scores: { rtl: 1, followups: [] } }),
      rec('wb', daysAgo(2), { wbHelp: true }),
      rec('fu', daysAgo(3), { followupGaveUp: true }),
      rec('rtl', daysAgo(1), { rtlPassed: false }),
    ];
    const order: string[] = [];
    for (let left = recs; left.length; left = left.filter((r) => r.problemId !== order.at(-1))) order.push(pickToday(left, NOW).review!.problemId);
    expect(order).toEqual(['rtl', 'fu', 'wb', 'scores']);
  });

  it('review: says whether the RTL was given up or just never passed', () => {
    expect(pickToday([rec('x', daysAgo(2), { rtlPassed: false, rtlGaveUp: true })], NOW).review?.reason).toBe('rtl-gave-up');
    expect(pickToday([rec('x', daysAgo(2), { rtlPassed: false })], NOW).review?.reason).toBe('rtl-not-passed');
  });

  it('review: among good results the lowest average wins, then the one practiced longest ago', () => {
    const low = rec('low', daysAgo(2), { scores: { whiteboard: 3, rtl: 4, followups: [] } });
    const high = rec('high', daysAgo(9), { scores: { whiteboard: 5, rtl: 4, followups: [] } });
    expect(pickToday([high, low], NOW).review).toEqual({ problemId: 'low', reason: 'scores', averageScore: 3.5, lastPracticedAt: daysAgo(2).toISOString(), standing: 'gold' });
    const older = rec('older', daysAgo(9), { scores: { whiteboard: 3, rtl: 4, followups: [] } });
    expect(pickToday([low, older], NOW).review?.problemId).toBe('older');
  });

  it('review: none when nothing was tried before today', () =>
    expect(pickToday([rec('a'), rec('b', new Date(2026, 11, 8, 9))], NOW).review).toBeUndefined());

  it('an abandoned session never makes a hot spot', () => {
    // gold run 7 days ago, then an unfinished session 3 days ago: the engine passes the gold run as `latest`
    const r = { ...rec('a', daysAgo(7)), lastStartedAt: daysAgo(3).toISOString() };
    expect(pickToday([r], NOW).review).toMatchObject({ problemId: 'a', reason: 'scores', standing: 'gold', lastPracticedAt: daysAgo(3).toISOString() });
  });

  it('a problem with only an abandoned session is still a new candidate', () =>
    expect(pickToday([{ problemId: 'a', lastStartedAt: daysAgo(2).toISOString() }], NOW).newProblemId).toBe('a'));

  it('a session started today keeps its problem out of the review pick', () => {
    const r = { ...rec('a', daysAgo(7), { rtlPassed: false }), lastStartedAt: new Date(NOW).toISOString() };
    expect(pickToday([r], NOW).review).toBeUndefined();
  });

  it('the review pick carries the standing', () =>
    expect(pickToday([rec('a', daysAgo(2), { rtlPassed: false })], NOW).review?.standing).toBe('hot'));
});
